import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const project = 'spriteforge-3d';
export const productionBranch = 'master';
export const launchKit = join(root, 'LAUNCH_KIT.md');
export const defaultSite = `https://${project}.pages.dev/`;
const npm = process.env.npm_execpath;

export function run(file, args, options = {}) {
  return spawnSync(file, args, { cwd: root, encoding: 'utf8', stdio: 'inherit', ...options });
}

export function checked(result, label) {
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${label} failed (exit ${result.status ?? 'unknown'}).${result.stderr?.trim() ? '\n' + result.stderr.trim() : ''}`);
  }
  return result.stdout?.trim() ?? '';
}

export function npmRun(script, { env, args = [] } = {}) {
  if (!npm) throw new Error(`Run this command with npm run ${script}.`);
  return checked(run(process.execPath, [npm, 'run', script, ...(args.length ? ['--', ...args] : [])], { env }), script);
}

export function liveSite(markdown = readFileSync(launchKit, 'utf8')) {
  return markdown.match(/https:\/\/[a-z\d-]+\.pages\.dev\b\/?/i)?.[0] ?? defaultSite;
}

export function itchProductUrl(input) {
  const url = (input ?? '').trim();
  return /^https:\/\/[a-z\d-]+\.itch\.io\/[a-z\d][a-z\d_-]*\/?$/i.test(url) ? url : '';
}

export function itchLinkFromKit(markdown) {
  return itchProductUrl(markdown.match(/^- Pro on itch\.io: ([^\r\n]+)/m)?.[1]);
}

export async function backfillLaunchLinks(itch, url) {
  const markdown = await readFile(launchKit, 'utf8');
  const previous = itchLinkFromKit(markdown);
  const updated = (previous ? markdown.replaceAll(previous, itch) : markdown)
    .replaceAll('[ITCH_URL]', itch)
    .replaceAll('[LIVE_URL]', url);
  if (updated !== markdown) {
    await writeFile(launchKit, updated);
    console.log(`Updated ${launchKit}`);
  }
}

export function productionEnv(overrides = {}) {
  return { ...process.env, ...overrides, BUILD_TARGET: 'pages', VITE_EDITION: 'free',
    VITE_SITE_URL: overrides.VITE_SITE_URL ?? liveSite() };
}

export function wrangler(args, options) {
  if (!npm) throw new Error('Run the deployment through its npm script.');
  return run(process.execPath, [join(dirname(npm), 'npx-cli.js'), '--yes', 'wrangler', ...args], options);
}

export function cloudflareLogin() {
  const status = wrangler(['whoami'], { stdio: 'pipe' });
  if (status.status === 0 && !/not authenticated|not logged in/i.test(status.stdout + status.stderr)) return;
  if (!process.stdin.isTTY || process.env.CLOUDFLARE_API_TOKEN) {
    throw new Error('Cloudflare authorization failed. Run npx wrangler whoami and npx wrangler login in PowerShell, or check the configured API token.');
  }
  console.log('请在打开的网页中授权 Cloudflare Wrangler。终端会等待浏览器确认。');
  checked(wrangler(['login']), 'Wrangler login');
  checked(wrangler(['whoami']), 'Wrangler identity check');
}

export function pagesProject() {
  const output = checked(wrangler(['pages', 'project', 'list', '--json'], { stdio: 'pipe' }), 'Cloudflare Pages projects');
  return JSON.parse(output).find((entry) => entry['Project Name'] === project);
}

export function pagesSite(entry) {
  const domain = String(entry?.['Project Domains'] ?? '').split(/[,\s]+/)
    .find((host) => /^[a-z\d-]+\.pages\.dev$/i.test(host));
  return domain && `https://${domain}/`;
}

export async function publishPages() {
  const entry = (html) => html.match(/<script\b[^>]*\bsrc="([^"]*\/assets\/[^"]+\.js)"/i)?.[1];
  const builtEntry = entry(readFileSync(join(root, 'dist', 'index.html'), 'utf8'));
  if (!builtEntry) throw new Error('The Pages build has no entry bundle.');
  const result = wrangler(['pages', 'deploy', 'dist', '--project-name', project, '--branch', productionBranch], { stdio: ['inherit', 'pipe', 'pipe'] });
  process.stdout.write(result.stdout ?? '');
  const output = checked(result, 'Cloudflare Pages deploy');
  const preview = output.match(/https:\/\/(?:[a-z\d-]+\.)+pages\.dev\b/i)?.[0];
  if (!preview) throw new Error('Wrangler did not report a Pages URL.');
  const host = new URL(preview).hostname.split('.').slice(-3).join('.');
  const url = `https://${host}/`;
  for (let attempt = 0; attempt < 8; attempt++) {
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) }).catch(() => null);
    if (response?.status === 200 && entry(await response.text()) === builtEntry) return url;
    await pause(2500);
  }
  throw new Error(`Wrangler uploaded the build, but ${url} does not yet serve the new bundle. Check the Pages production branch and deployment status.`);
}
