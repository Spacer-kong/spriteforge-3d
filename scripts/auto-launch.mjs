import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as pause } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { findChromium } from './smoke-release.mjs';
import { onItchEditor, prepareItchEditor } from './itch-editor.mjs';
import { backfillLaunchLinks, checked, itchProductUrl, launchKit, liveSite, npmRun, productionBranch, root, run } from './release-tools.mjs';
import { storeFiles } from './store-listing.mjs';

const { values } = parseArgs({ options: {
  itch: { type: 'string' }, analytics: { type: 'string' }, 'resume-deployed': { type: 'boolean' },
} });
if (values['resume-deployed'] && (!values.itch || values.analytics !== undefined)) {
  throw new Error('--resume-deployed requires --itch and uses the analytics configuration already deployed.');
}
const release = join(root, 'release');
const store = join(release, 'itch-store');
const profile = join(root, '.cache', 'itch-chrome-profile');
const editorUrl = 'https://itch.io/game/new';
const promotion = 'https://itch.io/dashboard/sales';
const message = 'Release v1.0: live itch.io checkout and launch automation';
const source = ['.env.example', '.github', '.gitignore', 'DEPLOY.md', 'LAUNCH_KIT.md', 'SPEC.md', 'index.html',
  'package.json', 'package-lock.json', 'public', 'scripts', 'src', 'tsconfig.json', 'vite.config.ts'];
const privatePaths = ['.cache', '.wrangler', 'release', 'node_modules', 'dist', 'dist-itch', '.env', '.env.local'];
const git = (args, options) => checked(run('git', args, options), `git ${args[0]}`);
const captureGit = (args) => git(args, { stdio: 'pipe' });
const validAnalytics = (token) => !token || /^[A-Za-z0-9_-]{1,128}$/.test(token);

function inspectGit() {
  const probes = [...privatePaths.slice(0, 6).map((directory) => `${directory}/launch-probe`),
    '.env', '.env.local', '.env.production', '.env.example'];
  const ignores = git(['check-ignore', '--no-index', '--stdin'], { input: probes.join('\n') + '\n', stdio: 'pipe' });
  const ignored = new Set(ignores.split(/\r?\n/));
  if (probes.slice(0, -1).some((item) => !ignored.has(item)) || ignored.has('.env.example')) {
    throw new Error('Git 忽略规则缺失，请检查 .cache/、release/ 和 .env.* 后重试。');
  }
  const tracked = captureGit(['ls-files', '-z']).split('\0').filter(Boolean);
  const sensitive = tracked.filter((file) => privatePaths.some((path) => file === path || file.startsWith(path + '/')) ||
    (/^\.env\./.test(file) && file !== '.env.example'));
  if (sensitive.length) throw new Error(`Git 已跟踪敏感路径，请先清理索引：${sensitive.join(', ')}`);
  const staged = captureGit(['diff', '--cached', '--name-only', '-z']).split('\0').filter(Boolean);
  if (staged.some((file) => !source.some((path) => file === path || file.startsWith(path + '/')))) {
    throw new Error('Git 暂存区有本项目发布范围之外的文件，请先处理再运行。');
  }
  const branch = captureGit(['branch', '--show-current']);
  const remote = captureGit(['remote', 'get-url', 'origin']);
  if (branch !== productionBranch || !/^(?:https:\/\/github\.com\/|git@github\.com:)[\w.-]+\/spriteforge-3d(?:\.git)?$/i.test(remote)) {
    throw new Error(`请在 GitHub SpriteForge 3D 的 ${productionBranch} 分支运行。`);
  }
}

function archive() {
  inspectGit();
  git(['status', '--short', '--branch']);
  git(['add', '-A', '--', ...source]);
  inspectGit();
  git(['diff', '--cached', '--check']);
  if (captureGit(['diff', '--cached', '--name-only'])) git(['commit', '-m', message]);
  git(['push', 'origin', productionBranch]);
  return captureGit(['rev-parse', 'HEAD']);
}

async function listingFromGuide() {
  const guide = await readFile(join(store, 'itch-page-guide.md'), 'utf8');
  const fields = Object.fromEntries([...guide.matchAll(/^\| ([^|\r\n]+) \| ([^|\r\n]+) \|$/gm)].map(([, key, value]) => [key, value]));
  const html = guide.match(/^```html\r?\n([\s\S]*?)\r?\n```/m)?.[1];
  const description = guide.match(/^## English description\r?\n\s*([\s\S]*?)\r?\n## HTML source/m)?.[1].trim();
  const price = fields['Base price']?.match(/^\$(\d+(?:\.\d{2})?) USD$/)?.[1];
  if (!html?.includes('href="https://spriteforge-3d.pages.dev/"') || !description || !price ||
      !fields.Title || !fields['Short description'] || !fields['Suggested tags'] ||
      fields.Classification !== 'Tool' || fields['Kind of project'] !== 'Downloadable') {
    throw new Error('上架指南缺少所需字段，请运行 npm run store:assets。');
  }
  const cover = join(store, storeFiles[0][0]);
  const screens = storeFiles.slice(1).map(([file]) => join(store, file));
  const zips = ['spriteforge-3d-pro-offline.zip', 'spriteforge-3d-pro-itch.zip'].map((file) => join(release, file));
  for (const path of [cover, ...screens, ...zips]) {
    if (!await stat(path).then((file) => file.isFile() && file.size > 0, () => false)) {
      throw new Error(`缺少上传文件 ${path}。请运行 npm run store:assets。`);
    }
  }
  return { title: fields.Title, short: fields['Short description'], tags: fields['Suggested tags'],
    price: Number(price).toFixed(2), html, description, cover, screens, zips };
}

function productUrl(input) {
  if (!URL.canParse(input)) return '';
  const url = new URL(input);
  if (url.username || url.password || url.port || [...url.searchParams.keys()].some((key) => /secret|password|token/i.test(key))) return '';
  return itchProductUrl(url.origin + url.pathname);
}

async function publicProduct(itch, title) {
  const response = await fetch(itch, { redirect: 'follow', signal: AbortSignal.timeout(12_000) });
  const canonical = productUrl(response.url);
  if (response.status !== 200 || !canonical || !new URL(canonical).hostname.endsWith('.itch.io')) {
    throw new Error(`商品页尚未公开可访问（HTTP ${response.status}）。`);
  }
  const html = await response.text();
  if (!html.includes(title)) throw new Error(`商品页内容与 ${title} 不匹配。`);
  return canonical;
}

async function browse(executablePath, listing, lines) {
  const context = await chromium.launchPersistentContext(profile, {
    executablePath, headless: false, viewport: null, locale: 'en-US',
  });
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(editorUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {});
    if (!await onItchEditor(page)) {
      console.log('请在弹出的 Chrome 窗口完成 itch.io 登录或人机验证。登录并进入建项页后按回车，或等脚本自动识别。');
    }
    while (!await onItchEditor(page)) {
      if (page.isClosed()) throw new Error('建项窗口已关闭。重新运行 npm run auto:launch 即可继续。');
      if (lines.length && !lines.shift().trim()) await page.goto(editorUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await pause(1000);
    }
    console.log('已检测到 itch.io 建项表单，开始填写并提交文件到上传控件。');
    const issues = await prepareItchEditor(page, listing);
    console.log('\n请核对已填字段和每个文件的上传进度，补齐需要手动处理的项目。');
    if (issues.length) console.log(`待手工核对：${issues.join('、')}`);
    console.log('1. 给离线主包勾选 Windows、macOS 和 Linux。');
    console.log('2. 选择 Public 后，由你点击 Save & view page。');
    console.log('3. 我会检测跳转后的商品页，也可在终端粘贴公开商品页 URL 后按回车。');
    const attempts = new Map();
    while (context.pages().length) {
      const supplied = lines.shift()?.trim();
      const candidates = [...new Set([supplied, ...context.pages().map((tab) => tab.url())].filter(Boolean).map(productUrl).filter(Boolean))];
      if (supplied && !productUrl(supplied)) console.log('请粘贴公开的 https://账号.itch.io/商品 路径。');
      for (const url of candidates) {
        if (Date.now() - (attempts.get(url) ?? 0) < 8000) continue;
        attempts.set(url, Date.now());
        try {
          return await publicProduct(url, listing.title);
        } catch (error) {
          console.log(`商品页等待验收：${error.message}`);
        }
      }
      await pause(900);
    }
    throw new Error('Chrome 已关闭。公开商品页可用后，用 npm run auto:launch -- --itch "<URL>" 从部署阶段继续。');
  } finally {
    await context.close();
  }
}

async function analyticsFromTerminal(lines) {
  if (values.analytics !== undefined) {
    if (!validAnalytics(values.analytics)) throw new Error('Cloudflare Web Analytics Token 格式无效。');
    return values.analytics;
  }
  if (!process.stdin.isTTY) return '';
  console.log('是否附带 Cloudflare Web Analytics Token？输入 Token 后回车。直接回车或 25 秒无输入则跳过。');
  for (let second = 0; second < 25; second++) {
    if (lines.length) {
      const token = lines.shift().trim();
      if (validAnalytics(token)) return token;
      console.log('Token 格式无效，请重试或按回车跳过。');
    }
    await pause(1000);
  }
  return '';
}

async function openDetached(file, args) {
  const child = spawn(file, args, { detached: true, stdio: 'ignore' });
  await once(child, 'spawn');
  child.unref();
}

inspectGit();
console.log('阶段 0 完成：Chrome 配置、release 和本地环境文件均被 Git 忽略且未跟踪。');
const listing = await listingFromGuide();
const executablePath = await findChromium();
if (!executablePath) throw new Error('找不到本机 Chrome，请设置 CHROME_PATH。');
const terminal = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
const lines = [];
terminal.on('line', (line) => lines.push(line));
try {
  console.log('阶段 1 · itch.io 商品准备');
  let itch;
  if (values.itch !== undefined) {
    const supplied = productUrl(values.itch);
    if (!supplied) throw new Error('请通过 --itch 提供已公开的 itch.io 商品页。');
    itch = await publicProduct(supplied, listing.title);
  } else {
    itch = await browse(executablePath, listing, lines);
  }
  console.log(`公开商品页已确认：${itch}`);
  if (values['resume-deployed']) {
    console.log('阶段 2 · 重新验收已部署官网并回填链接');
    terminal.close();
    const url = liveSite();
    npmRun('smoke:live', { args: ['--url', url, '--itch', itch] });
    await backfillLaunchLinks(itch, url);
    npmRun('launch:hub', { args: ['--no-open'] });
  } else {
    console.log('阶段 2 · 官网部署与购买链路验收');
    const analytics = await analyticsFromTerminal(lines);
    terminal.close();
    npmRun('publish:site', {
      env: analytics ? process.env : { ...process.env, VITE_CF_ANALYTICS_TOKEN: '' },
      args: ['--itch', itch, '--no-open', ...(analytics ? ['--analytics', analytics] : [])],
    });
  }
  const kit = await readFile(launchKit, 'utf8');
  const hub = await readFile(join(release, 'launch-hub.html'), 'utf8');
  if (!kit.includes(itch) || !hub.includes(itch) || /\[(?:LIVE|ITCH)_URL\]/.test(kit + hub)) {
    throw new Error('推广文案链接校验失败。');
  }
  console.log('阶段 3 · GitHub v1.0 归档');
  const hash = archive();
  console.log('阶段 4 · 发版控制台和卖家入口');
  npmRun('launch:hub');
  await openDetached(executablePath, [`--user-data-dir=${profile}`, '--new-window', promotion]);
  if (process.platform === 'win32') await openDetached('explorer.exe', [release]);
  console.log('\n请在 Promotions 建立 14 天 $9 早鸟折扣，并确认 Seller Payout 收款设置。');
  console.log(`公网免费地址：${liveSite(kit)}\nitch.io 商店：${itch}\n线上验收：官网和商品页 HTTP 200，控制台 0 报错，8 方向锁定导出准确指向商品页。\nGit 提交：${hash}`);
} finally {
  terminal.close();
}
