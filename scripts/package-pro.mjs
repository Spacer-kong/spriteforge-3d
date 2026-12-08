import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { build } from 'vite';
import { itchFiles, writeZip } from './release-archives.mjs';
import { root } from './release-tools.mjs';

const release = join(root, 'release');
await mkdir(release, { recursive: true });
const temp = await mkdtemp(join(release, '.build-pro-'));
const web = join(temp, 'web');
const offline = join(temp, 'offline');
const readme = `SpriteForge 3D Pro — Offline Edition

1. Extract the ZIP to a folder you can find again.
2. Double-click SpriteForge3D-Pro.html. If it opens in a text editor, use
   Open with and choose Chrome, Edge, or another WebGL 2 browser.
3. Try the built-in knight or import your own .glb/.gltf model. For .gltf,
   select its companion .bin and texture files along with the model.
4. Choose Export sprites to save sprite sheets, normal maps, atlas JSON,
   or looping GIFs.

The one HTML file runs offline in a WebGL 2 browser on Windows, macOS, or
Linux. It needs no installer, local server, account, or activation. Keep the
HTML file somewhere handy so you can open it again without internet access.
`;

try {
  process.env.VITE_EDITION = 'pro';
  process.env.VITE_PRO_CHECKOUT_URL = '';
  process.env.BUILD_TARGET = 'itch';
  await build({ root, build: { outDir: web } });
  const webFiles = await itchFiles(web);

  process.env.BUILD_TARGET = 'offline';
  await build({ root, build: { outDir: offline } });
  const files = await readdir(offline);
  if (files.length !== 1 || files[0] !== 'index.html') {
    throw new Error(`Expected exactly one offline HTML build file, found: ${files.join(', ')}`);
  }
  const html = await readFile(join(offline, 'index.html'));
  await writeZip(join(release, 'spriteforge-3d-pro-itch.zip'), webFiles);
  await writeZip(join(release, 'spriteforge-3d-pro-offline.zip'), [
    ['SpriteForge3D-Pro.html', html],
    ['README.txt', readme],
  ]);
} finally {
  if (dirname(temp) === release && basename(temp).startsWith('.build-pro-')) {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}
