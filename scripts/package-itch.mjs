import { spawnSync } from 'node:child_process';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const root = fileURLToPath(new URL('../', import.meta.url));
const buildDir = join(root, 'dist-itch');
const releaseDir = join(root, 'release');
const outputPath = join(releaseDir, 'spriteforge-3d-itch.zip');
const npm = process.env.npm_execpath;
if (!npm) throw new Error('Run this script with npm run package:itch.');
const build = spawnSync(process.execPath, [npm, 'run', 'build:itch'], { cwd: root, stdio: 'inherit' });
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);

const entries = (await readdir(buildDir, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => relative(buildDir, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .sort();
const files = new Set(entries);
if (!files.has('index.html')) throw new Error('dist-itch/index.html is missing.');

const html = await readFile(join(buildDir, 'index.html'), 'utf8');
const resourceRefs = [
  ...Array.from(html.matchAll(/\b(?:src|href|poster)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi),
    (match) => match[1] ?? match[2] ?? match[3]),
  ...Array.from(html.matchAll(/<meta\s+(?:property|name)=["'](?:og:image|twitter:image)["']\s+content=["']([^"']+)["']/gi),
    (match) => match[1]),
];

if (!resourceRefs.some((ref) => ref.startsWith('./assets/') && ref.endsWith('.js'))) {
  throw new Error('Could not find a relative app bundle in dist-itch/index.html.');
}
for (const ref of resourceRefs) {
  if (!ref.startsWith('./') || !files.has(decodeURIComponent(ref.slice(2).split(/[?#]/, 1)[0]))) {
    throw new Error(`Invalid asset reference in dist-itch/index.html: ${ref}`);
  }
}
console.log(`Validated ${resourceRefs.length} relative HTML references.`);

const zip = new JSZip();
for (const name of entries) {
  zip.file(name, await readFile(join(buildDir, name)), { createFolders: false });
}
const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
const archive = await JSZip.loadAsync(bytes, { checkCRC32: true });
if (!archive.file('index.html') || Object.keys(archive.files).length !== entries.length) {
  throw new Error('ZIP validation failed. index.html must be at the archive root.');
}

await mkdir(releaseDir, { recursive: true });
const temporaryPath = `${outputPath}.${process.pid}.tmp`;
try {
  await writeFile(temporaryPath, bytes);
  await rename(temporaryPath, outputPath);
} finally {
  await rm(temporaryPath, { force: true });
}
console.log(`ZIP: ${outputPath} (${bytes.length.toLocaleString('en-US')} bytes, ${(bytes.length / 1024).toFixed(1)} KiB)`);
