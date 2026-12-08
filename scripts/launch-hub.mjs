import { readFile, mkdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { itchLinkFromKit, launchKit, liveSite, root, run } from './release-tools.mjs';
import { field, htmlEscape as quote, itchListing, section as readSection, storeFiles } from './store-listing.mjs';

const { values } = parseArgs({ options: { 'no-open': { type: 'boolean' } } });
const release = join(root, 'release');
const video = 'spriteforge-demo-10s.mp4';
const zip = 'spriteforge-3d-pro-itch.zip';
const offlineZip = 'spriteforge-3d-pro-offline.zip';
const store = join(release, 'itch-store');
const sheet = 'demo-contact-sheet.png';
const output = join(release, 'launch-hub.html');
const fileExists = (file) => stat(file).then((item) => item.isFile(), () => false);
const originalKit = await readFile(launchKit, 'utf8');
const url = liveSite(originalKit);
const itchUrl = itchLinkFromKit(originalKit);
const kit = originalKit.replaceAll('[LIVE_URL]', url);
const section = (title, source = kit, level = '##') => readSection(source, title, level);

const x = section('X');
const xPost = field(x, 'Launch post').split('\n').filter((line) => !/https?:\/\//.test(line)).join('\n').replace(/\n{3,}/g, '\n\n');
const xReply = `${field(x, 'Reply 1')}\n\nTry it: ${url}\nitch.io: ${itchUrl || '[ITCH_URL]'}`;
const xIntent = `https://x.com/intent/tweet?${new URLSearchParams({ text: xPost })}`;
const subreddits = ['gamedev', 'threejs', 'pixelart'];
const reddit = section('Reddit');
const listing = itchListing(kit);
const douyin = '做了个小工具，把 3D 小骑士变成像素精灵。10 秒看四色复古到高清像素，再切到八方向图集和法线图。你更喜欢哪一版？\n\n#独立游戏开发 #像素画 #游戏制作';
const bilibili = '开发记录｜把 GLB 动画烘成游戏用精灵图。演示里同一段骑士走路切了 4 套风格，后面是八方向图集和逐帧对齐的法线图。欢迎拿自己的模型来试，有导入问题可以点 Feedback。\n\n体验：' + url + '\n#独立游戏开发# #像素美术# #ThreeJS#';
const commands = [
  ['发布体检', 'npm run verify:release'],
  ['公网冒烟', 'npm run smoke:live'],
  ['本地验收', 'npm run smoke:live -- --local'],
  ['打包 Pro 双交付版', 'npm run package:pro'],
  ['生成 itch.io 商店素材', 'npm run store:assets'],
  ['发布免费版并绑定商品页', `npm run publish:site -- --itch "${itchUrl || 'https://<YOUR-ACCOUNT>.itch.io/<YOUR-PRO-PRODUCT>'}"`],
];
const checks = [
  ['release', '发布体检通过，Pages 冒烟无报错'],
  ['import', '无痕导入一个外部 GLB，验证免费 PNG 与 GIF'],
  ['video', '检查五张视频关键帧，确认 8 方向、法线及切换顺序'],
  ['itch-downloadable', '确认 itch.io 项目为 Downloadable、早鸟价有效、离线主包可下载'],
  ['feedback', '测试 Feedback 模板与统计面板，记录发帖时间'],
  ['posts', '核对平台版规和素材，在平台网页手动发布'],
  ['48h', '上线后 48 小时回看访问量与 Issues，整理导入和导出反馈'],
  ['pro', '验证买家可下载两份 Pro 包，并从 ZIP 解压双击离线版'],
];

await mkdir(release, { recursive: true });
const videoReady = await fileExists(join(release, video));
const times = ['0.5', '2.5', '4.5', '7.0', '9.0'];
let sheetReady = false;
if (videoReady && run('ffmpeg', ['-version'], { stdio: 'pipe' }).status === 0) {
  const frames = times.map((_, index) => `[${index}:v]scale=256:144,setsar=1[v${index}]`).join(';');
  const stack = times.map((_, index) => `[v${index}]`).join('') + 'hstack=inputs=5';
  const result = run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    ...times.flatMap((time) => ['-ss', time, '-i', join(release, video)]),
    '-filter_complex', `${frames};${stack}`, '-frames:v', '1', '-update', '1', join(release, sheet),
  ]);
  sheetReady = result.status === 0 && await fileExists(join(release, sheet));
  if (!sheetReady) console.warn('FFmpeg could not generate the demo contact sheet.');
}

const link = (url, label) => `<a href="${quote(url)}" target="_blank" rel="noopener noreferrer">${quote(label)} ↗</a>`;
const copy = (text, label = '复制文案') => `<button type="button" data-copy="${quote(text)}">${label}</button>`;
const card = (heading, text, url, action) => `<article><h3>${heading}</h3><pre>${quote(text)}</pre><div class="actions">${copy(text)}${link(url, action)}</div></article>`;
const item = (label, value) => `<div class="field"><strong>${label}</strong><pre>${quote(value)}</pre>${copy(value, '复制')}</div>`;
const guideReady = await fileExists(join(store, 'itch-page-guide.md'));
const storeGallery = (await Promise.all(storeFiles.map(async ([file, label]) => {
  if (!await fileExists(join(store, file))) return '';
  return `<figure><a href="./itch-store/${file}" target="_blank" rel="noopener">
    <img src="./itch-store/${file}" alt="${quote(label)}" loading="lazy"></a>
    <figcaption>${quote(label)}${copy(join(store, file), '复制路径')}</figcaption></figure>`;
}))).join('');
const postCards = subreddits.map((name, index) => {
  const draft = section(`r/${name}`, reddit, '###');
  const title = field(draft, 'Title');
  const body = field(draft, 'Body');
  const note = name === 'pixelart' ? '检查社区是否允许 3D 渲染辅助作品，并保留无外链正文。'
    : name === 'gamedev' ? '检查自我推广规则和反馈专帖要求。先以工作流问题发起讨论。'
    : '检查项目展示规则，准备说明 Three.js 渲染流程与复现步骤。';
  return `<article role="tabpanel" id="reddit-${name}" aria-labelledby="tab-${name}" ${index ? 'hidden' : ''}>
    <h3>r/${name}</h3>${item('标题', title)}${item('正文', body)}
    <p>${note}</p><div class="actions">${copy(title + '\n\n' + body)}
    ${link(`https://www.reddit.com/r/${name}/submit`, '打开投稿页')}
    ${link(`https://www.reddit.com/r/${name}/about/rules/`, '查看版规')}</div></article>`;
}).join('');
const html = `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SpriteForge 3D 发版控制台</title>
<style>
:root{color-scheme:dark;--bg:#10131a;--panel:#1a1f2b;--line:#343d50;--text:#e9edf5;--muted:#adb6c7;--accent:#c3f47e}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.6 system-ui,sans-serif}
header,main{max-width:1240px;margin:auto;padding:24px}header{padding-bottom:0}h1,h2,h3,p{margin:0 0 10px}
h1{font-size:clamp(24px,4vw,38px)}h2{font-size:21px}h3{font-size:16px}section{margin-bottom:24px}
article,.panel{min-width:0;padding:16px;background:var(--panel);border:1px solid var(--line);border-radius:10px}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.video{grid-template-columns:2fr 3fr;align-items:start}
.actions,.tabs{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.tabs{margin:12px 0}
video,img{display:block;width:100%;height:auto;border-radius:6px;background:#0c0e13}p,small{color:var(--muted)}
button,a{color:var(--accent)}button{background:#242d3a;border:1px solid var(--line);padding:5px 10px;border-radius:5px;font:inherit;cursor:pointer}
button:hover,button[aria-selected="true"]{border-color:var(--accent)}a{text-underline-offset:3px}
input[type="url"]{width:min(100%,290px);padding:6px;border:1px solid var(--line);border-radius:4px;background:#141823;color:var(--text)}
pre,code{font:13px/1.6 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere;color:#d9e0eb}
pre{background:#141823;padding:9px;border-radius:4px;margin:7px 0 10px}.field{margin:12px 0}
.check{display:flex;gap:10px;align-items:baseline;padding:6px 0}.check input{accent-color:var(--accent)}
.store-fields,.store-gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:12px 0}
.store-gallery figure{margin:0;min-width:0}.store-gallery img{aspect-ratio:16/10;object-fit:contain}
.store-gallery figcaption{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between;margin-top:6px}
.store-fields .field{margin:0}.store-copy h2{margin-top:14px;font-size:17px}.store-copy p:first-child{font-size:16px}
.store-copy li{margin:5px 0}.store-copy ol,.store-copy ul{padding-left:22px}
#status{position:fixed;bottom:16px;right:16px;background:#212a37;color:var(--accent);border-radius:6px;padding:6px 10px}
#status:empty{display:none}@media(max-width:760px){.grid{grid-template-columns:1fr}header,main{padding:16px}}
</style></head>
<body><header><h1>SpriteForge 3D 发版控制台</h1>${link(url, url)}</header><main>
<section><h2>视频快速验收</h2><div class="grid video">
<article>${videoReady ? `<video id="demo" controls preload="metadata" src="./${video}"></video>` : '<p>运行 npm run record:demo 生成 MP4。</p>'}
<div class="actions">${copy(join(release, video), '复制 MP4 路径')}${copy(join(release, zip), '复制 Pro 自托管 ZIP 路径')}
${copy(join(release, offlineZip), '复制 Pro 离线 ZIP 路径')}</div></article>
<article>${sheetReady ? `<img src="./${sheet}" alt="骑士旋转、Classic RPG、GameBoy、八方向彩色及法线图集">` : '<p>安装 FFmpeg 后重新生成控制台，可查看五帧缩略图。</p>'}
<div class="actions">${videoReady ? times.map((time) => `<button type="button" data-seek="${time}">${time}s</button>`).join('') : ''}</div></article>
</div></section>
<section><h2>推广文案</h2><div class="grid">
${card('X · 主帖', xPost, xIntent, '打开预填主帖')}
<article><h3>X · 首条评论</h3><pre>${quote(xReply)}</pre><div class="actions">${copy(xReply)}</div>
<form id="reply-form" data-text="${quote(xReply)}" class="actions">
<label for="post-url">主帖链接</label><input id="post-url" type="url" placeholder="https://x.com/…/status/…" required>
<button>打开回复编辑器 ↗</button></form></article>
</div>
<div class="tabs" role="tablist" aria-label="Reddit 社区">${subreddits.map((name, index) =>
  `<button type="button" role="tab" id="tab-${name}" aria-controls="reddit-${name}" aria-selected="${index === 0}">r/${name}</button>`).join('')}</div>
${postCards}
<article style="margin:12px 0"><h3>itch.io 上架</h3>
<p>免费在线试玩由 Cloudflare Pages 提供。itch.io 买断商品交付 Windows、macOS 和 Linux 浏览器可双击运行的离线单文件版。</p>
<div class="actions">${link('https://itch.io/game/new', '创建 Downloadable 项目')}
${itchUrl ? link(itchUrl, '打开 Pro 商品页') : ''}
${guideReady ? link('./itch-store/itch-page-guide.md', '上架字段与详情页指南') : ''}
${guideReady ? link('./itch-store/', '打开素材目录') : ''}${copy(store, '复制素材目录路径')}</div>
<div class="store-fields">${listing.fields.map(([name, value]) => item(name, value)).join('')}</div>
<div class="store-copy">${listing.html}</div>
<div class="actions">${copy(listing.html, '复制详情 HTML')}${copy(listing.description, '复制详情 Markdown')}
${copy(join(release, offlineZip), '复制离线主包路径')}${copy(join(release, zip), '复制可选自托管包路径')}</div>
${storeGallery ? `<div class="store-gallery">${storeGallery}</div>` : '<p>运行 npm run store:assets 生成封面、截图、GIF 和上架指南。</p>'}</article>
<div class="grid">${card('抖音 · 开发记录', douyin, 'https://creator.douyin.com/', '打开创作者中心')}
${card('B 站 · 动态', bilibili, 'https://t.bilibili.com/', '打开动态发布页')}</div></section>
<section><h2>数据与变现</h2><div class="panel">
<div class="actions">${link('https://dash.cloudflare.com/?to=/:account/workers-and-pages', 'Cloudflare Pages')}
${link('https://dash.cloudflare.com/?to=/:account/web-analytics', 'Web Analytics')}
${link('https://itch.io/dashboard', 'itch.io 创作者后台')}</div>
<p>Pages 统计可用控制台自动注入，或使用构建变量手动注入，任选一种。</p>
<p>Cloudflare Pages 发布免费试玩。itch.io 商品页交付买断的 Pro 离线单文件版，可选下载自托管静态包。</p>
${commands.map(([label, value]) => item(label, value)).join('')}</div></section>
<section><h2>发布验收清单</h2><div class="panel">
${checks.map(([id, label]) => `<label class="check"><input type="checkbox" data-check="${id}">${label}</label>`).join('')}
<small>勾选进度保存在当前浏览器。X、Reddit 和国内平台均由你在发布页确认并发送。</small>
</div></section><div id="status" role="status" aria-live="polite"></div></main>
<script>
const status = document.getElementById('status');
let statusTimer;
async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const field = document.createElement('textarea');
    field.value = value;
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.append(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    return copied;
  }
}
document.querySelectorAll('[data-copy]').forEach((button) => button.addEventListener('click', async () => {
  status.textContent = await copyText(button.dataset.copy) ? '已复制' : '剪贴板不可用，请选中文字后复制';
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { status.textContent = ''; }, 2000);
}));
document.getElementById('reply-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = document.getElementById('post-url');
  const post = new URL(input.value);
  const parts = post.pathname.split('/').filter(Boolean);
  const id = parts.at(-1);
  if (post.protocol !== 'https:' || !['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(post.hostname) ||
      parts.at(-2) !== 'status' || !/^[0-9]+$/.test(id ?? '')) {
    input.setCustomValidity('请输入已发布的 X 主帖链接');
    input.reportValidity();
    return;
  }
  const query = new URLSearchParams({ in_reply_to: id, text: event.currentTarget.dataset.text });
  window.open('https://x.com/intent/tweet?' + query, '_blank', 'noopener,noreferrer');
});
document.getElementById('post-url').addEventListener('input', (event) => event.target.setCustomValidity(''));
const tabs = [...document.querySelectorAll('[role=tab]')];
function selectTab(tab) {
  tabs.forEach((item) => {
    item.setAttribute('aria-selected', String(item === tab));
    item.tabIndex = item === tab ? 0 : -1;
    document.getElementById(item.getAttribute('aria-controls')).hidden = item !== tab;
  });
}
selectTab(tabs[0]);
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (event) => {
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    const next = tabs[(index + direction + tabs.length) % tabs.length];
    selectTab(next);
    next.focus();
  });
});
document.querySelectorAll('[data-seek]').forEach((button) => button.addEventListener('click', () => {
  const demo = document.getElementById('demo');
  demo.currentTime = Number(button.dataset.seek);
  demo.pause();
}));
document.querySelectorAll('[data-check]').forEach((box) => {
  const key = 'spriteforge-launch-check-' + box.dataset.check;
  try { box.checked = localStorage.getItem(key) === 'true'; } catch {}
  box.addEventListener('change', () => {
    try { localStorage.setItem(key, String(box.checked)); } catch {}
  });
});
</script></body></html>\n`;

await writeFile(output, html);
console.log(`Launch hub: ${output}`);
if (!values['no-open']) {
  const href = pathToFileURL(output).href;
  if (process.platform === 'win32') {
    // Explorer hands the local HTML file to its registered default browser.
    run('explorer.exe', [output], { stdio: 'ignore' });
  } else {
    const browser = process.platform === 'darwin' ? 'open' : 'xdg-open';
    const result = run(browser, [href], { stdio: 'ignore' });
    if (result.status !== 0) console.warn(`Open ${href} in your browser.`);
  }
}
