import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, parseSync } from 'vite';
import JSZip from 'jszip';
import { itchProductUrl } from './release-tools.mjs';
import { smokeRelease } from './smoke-release.mjs';
import { smokeFree, smokeOffline } from './smoke-editions.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'dist');
const npm = process.env.npm_execpath;
if (!npm) throw new Error('Run this script with npm run verify:release.');
const canary = `spriteforge-release-canary-${randomUUID()}`;
const releaseEnv = { ...process.env, BUILD_TARGET: 'pages', VITE_EDITION: 'free', VITE_DEV_BYPASS_KEY: canary };
const webZip = join(root, 'release', 'spriteforge-3d-pro-itch.zip');
const offlineZip = join(root, 'release', 'spriteforge-3d-pro-offline.zip');
const checks = [];

async function run(name, check) {
  try {
    const detail = await check();
    checks.push({ name, status: detail === null ? 'SKIP' : 'PASS', detail: detail ?? 'Chrome or Playwright Chromium was not found' });
    return true;
  } catch (error) {
    checks.push({ name, status: 'FAIL', detail: error.message });
    return false;
  }
}

function npmRun(script, env = process.env) {
  const result = spawnSync(process.execPath, [npm, 'run', script], { cwd: root, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Exit code ${result.status ?? 'unknown'}`);
  return 'exit code 0';
}

async function filesUnder(directory, extensions) {
  return (await readdir(directory, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile() && extensions.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

function importsThree(filename, code) {
  const { program, errors } = parseSync(filename, code);
  if (errors.length) throw new Error(`Could not parse ${relative(root, filename)}`);
  const sourceNodes = new Set(['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression', 'TSImportType']);
  function visit(node) {
    if (!node || typeof node !== 'object') return false;
    let specifier;
    if (sourceNodes.has(node.type)) specifier = node.source;
    if (node.type === 'TSExternalModuleReference') specifier = node.expression;
    if (node.type === 'CallExpression' && node.callee.name === 'require') specifier = node.arguments[0];
    const name = specifier?.type === 'TemplateLiteral' && !specifier.expressions.length
      ? specifier.quasis[0].value.cooked
      : specifier?.value;
    return (typeof name === 'string' && /^three(?:\/|$)/.test(name)) || Object.values(node).some(visit);
  }
  return visit(program);
}

await run('a1. npm run typecheck', () => npmRun('typecheck'));
const built = await run('a2. npm run build', () => npmRun('build', releaseEnv));
const packaged = await run('a3. npm run package:itch', () => npmRun('package:itch', releaseEnv));
const packagedPro = await run('a4. npm run package:pro', () => npmRun('package:pro', releaseEnv));

await run('b. React Three.js imports', async () => {
  const files = await filesUnder(join(root, 'src/components'), /\.[cm]?[jt]sx?$/);
  if (!files.length) throw new Error('No component sources found.');
  const offenders = [];
  for (const filename of files) {
    if (importsThree(filename, await readFile(filename, 'utf8'))) offenders.push(relative(root, filename));
  }
  if (offenders.length) throw new Error(offenders.join(', '));
  return `0 direct imports in ${files.length} files`;
});

await run('c. Bundled legacy license markers, bypass keys and localhost', async () => {
  if (!built || !packaged || !packagedPro) throw new Error('All fresh build outputs are required for this check.');
  const secrets = new Set([canary]);
  for (const mode of ['development', 'production']) {
    const key = loadEnv(mode, root, 'VITE_').VITE_DEV_BYPASS_KEY?.trim();
    if (key) secrets.add(key);
  }
  let count = 0;
  function check(code, filename) {
    if (/VITE_DEV_BYPASS_KEY|VITE_PRO_PRODUCT_ID|api\.lemonsqueezy\.com|\blocalhost\b|\b127\.0\.0\.1\b|\b0\.0\.0\.0\b|\[::1\]/i.test(code) ||
        [...secrets].some((secret) => code.includes(secret) || code.includes(JSON.stringify(secret).slice(1, -1)))) {
      throw new Error(`Found a legacy license, bypass, or loopback marker in ${filename}`);
    }
    count++;
  }
  for (const directory of [dist, join(root, 'dist-itch')]) {
    const files = await filesUnder(directory, /\.[cm]?js$/);
    if (!files.length) throw new Error(`No JavaScript found in ${relative(root, directory)}`);
    for (const filename of files) {
      check(await readFile(filename, 'utf8'), relative(root, filename));
    }
  }
  for (const filename of [webZip, offlineZip]) {
    const zip = await JSZip.loadAsync(await readFile(filename), { checkCRC32: true });
    for (const file of zip.file(/\.(?:[cm]?js|html)$/)) {
      check(await file.async('string'), file.name);
    }
  }
  return `${count} files scanned across Free and Pro, including a legacy bypass canary`;
});

await run('d. Git ignore rules and environment template', () => {
  const probes = ['node_modules/probe.js', 'dist/probe.js', 'dist-itch/probe.js', 'release/probe.zip', '.env', '.env.local'];
  const git = (args, input) => spawnSync('git', args, { cwd: root, input, encoding: 'utf8' });
  const ignored = git(['check-ignore', '--no-index', '--stdin'], [...probes, '.env.example'].join('\n') + '\n');
  const matches = new Set(ignored.stdout?.trim().split(/\r?\n/) ?? []);
  if (ignored.status !== 0 || probes.some((probe) => !matches.has(probe)) || matches.has('.env.example')) {
    throw new Error('Ignore rules do not match the release directories and environment files.');
  }
  const tracked = git(['ls-files', '--error-unmatch', '--', '.env.example']);
  if (tracked.status !== 0) throw new Error('.env.example is not tracked.');
  const privateFiles = git(['ls-files', '--', 'node_modules', 'dist', 'dist-itch', 'release', '.env', '.env.local']);
  if (privateFiles.status !== 0 || privateFiles.stdout.trim()) throw new Error('Ignored files are already tracked.');
  return 'all six paths ignored, .env.example tracked';
});

await run('e. Headless browser', async () => {
  if (!built) throw new Error('A fresh Pages build is required for the browser test.');
  const result = await smokeRelease(dist);
  return result && `console errors = ${result.consoleErrors}, editor and export dialog loaded`;
});

await run('f. Production share card', async () => {
  if (!built) throw new Error('A fresh Pages build is required for this check.');
  const png = await readFile(join(dist, 'og-image.png'));
  if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      png.readUInt32BE(16) !== 1200 || png.readUInt32BE(20) !== 630) throw new Error('Expected a 1200 × 630 PNG.');
  const html = await readFile(join(dist, 'index.html'), 'utf8');
  for (const key of ['property="og:image"', 'name="twitter:image"']) {
    if (!html.match(new RegExp(`<meta ${key} content="[^"]*\\/og-image\\.png"`))) {
      throw new Error(`The production page is missing ${key} for og-image.png.`);
    }
  }
  return '1200 × 630 PNG and both image tags';
});

await run('g. Free downloads and Pro gate', async () => {
  if (!built) throw new Error('A fresh Free Pages build is required.');
  const checkout = itchProductUrl(loadEnv('production', root, 'VITE_').VITE_PRO_CHECKOUT_URL);
  return smokeFree(root, checkout);
});

await run('h. Offline Pro file:// downloads', async () => {
  if (!packagedPro) throw new Error('A fresh Pro offline ZIP is required.');
  return smokeOffline(offlineZip);
});

console.log('\nRelease verification');
for (const { name, status, detail } of checks) console.log(`${status.padEnd(4)}  ${name} (${detail})`);
if (checks.some(({ status }) => status === 'FAIL')) process.exitCode = 1;
