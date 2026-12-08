import { parseArgs } from 'node:util';
import { checked, npmRun, run } from './release-tools.mjs';

const { values } = parseArgs({ options: { target: { type: 'string' } } });
if (!/^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*$/.test(values.target ?? '')) {
  throw new Error('Usage: npm run push:itch -- --target <username>/spriteforge-3d');
}
const butler = process.env.BUTLER_PATH || 'butler';
npmRun('package:itch');
if (run(butler, ['version'], { stdio: 'pipe' }).status !== 0) {
  console.error([
    'itch.io Butler 未安装或不在 PATH 中，ZIP 已重新打包。',
    '1. 从 https://itchio.itch.io/butler 下载 Windows 版并解压。把目录加到 PATH，或设置 BUTLER_PATH 为 butler.exe 的绝对路径。',
    '2. 在 PowerShell 运行 butler login，在浏览器授权。',
    '3. 第一次在 https://itch.io/game/new 网页创建 HTML 项目并保存。运行推包命令后在编辑页把 html5 文件标记为浏览器可玩。后续对同一个目标重复运行即可更新。',
  ].join('\n'));
  process.exitCode = 1;
} else {
  console.log('若 Butler 尚未授权，请在浏览器完成登录，或先在 PowerShell 运行 butler login。');
  checked(run(butler, ['push', 'release/spriteforge-3d-itch.zip', `${values.target}:html5`]), 'Butler push');
  console.log('首次上传后，请在 itch.io 编辑页将 html5 文件标记为 Playable in browser。');
}
