import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';
import { findChromium } from './smoke-release.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const release = join(root, 'release');
const name = 'spriteforge-demo-10s';
const width = 1280;
const height = 720;
const fps = 30;
const seconds = 10;
const frameName = (frame) => `frame-${String(frame).padStart(3, '0')}.png`;

async function click(locator) {
  // DOM clicks avoid Playwright's animation-frame stability check on the paused clock.
  await locator.evaluate((button) => button.click());
}

async function waitForAtlas(page, atlasWidth, atlasHeight) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await page.locator(`.atlas-preview canvas[width="${atlasWidth}"][height="${atlasHeight}"]`).count()) return;
    await page.clock.runFor(32);
  }
  const error = await page.locator('.export-error').allTextContents();
  throw new Error(`The ${atlasWidth} × ${atlasHeight} atlas did not render. ${error.join(' ')}`.trim());
}

async function capture(page, url, directory) {
  await page.clock.install();
  await page.goto(url);
  await page.waitForFunction(() => Number(document.querySelector('.timeline input')?.value) > 0.02);
  await page.addStyleTag({ content: `
    * { scrollbar-width: none !important; }
    *::-webkit-scrollbar, .debug-indicator, .stage-help { display: none !important; }
  ` });

  const button = (name) => page.getByRole('button', { name, exact: true });
  const exportButton = button('Export sprites');
  const dialog = page.getByRole('dialog', { name: 'Export sprites' });
  const normalTab = button('Normal atlas');
  const atlas = page.locator('.atlas-preview canvas');
  const yaw = page.getByRole('slider', { name: 'Yaw', exact: true });
  const stage = await page.locator('.stage').boundingBox();
  if (!stage) throw new Error('The model viewport did not open.');
  const x = Math.round(stage.x + stage.width * 0.75);
  const y = Math.round(stage.y + stage.height * 0.47);
  const dragLength = Math.round(180 / 0.65);

  // Warm the export dialog and enable normals while the recording is off.
  await exportButton.click();
  await atlas.waitFor();
  await dialog.getByRole('checkbox', { name: 'Normal map', exact: true }).check();
  await page.waitForFunction(() => [...document.querySelectorAll('.atlas-tabs button')].at(-1)?.disabled === false);
  await dialog.getByRole('button', { name: 'Close export', exact: true }).click();
  // Set the starting angle by dragging from 45° to 225° using the same viewport controls.
  await button('Isometric').click();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - dragLength, y);
  await page.mouse.up();
  if (Number(await yaw.inputValue()) !== 225) throw new Error('Could not set the opening camera angle.');
  await page.locator('.right-panel').evaluate((panel) => { panel.scrollTop = 0; });
  await page.evaluate(() => document.activeElement?.blur());
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));

  const styles = new Map([[0, 'Clean Raw'], [60, 'Classic RPG'], [105, 'GameBoy 1989'], [150, 'HD Pixel']]);
  let clock = 0;
  for (let frame = 0; frame < fps * seconds; frame++) {
    if (frame <= 60) {
      await page.mouse.move(x - Math.round(dragLength * frame / 60), y);
      if (frame === 0) await page.mouse.down();
      if (frame === 60) {
        await page.mouse.up();
        if (Number(await yaw.inputValue()) !== 45) throw new Error('The 180° orbit did not finish at 45°.');
      }
    }
    const style = styles.get(frame);
    if (style) {
      await click(button(style));
      if (await button(style).getAttribute('aria-pressed') !== 'true') throw new Error(`${style} did not activate.`);
    }
    if (frame === 195) {
      await click(exportButton);
      await dialog.getByRole('combobox', { name: 'Directions', exact: true }).selectOption('8');
      await waitForAtlas(page, 1536, 1024);
      if (await button('Color atlas').getAttribute('aria-pressed') !== 'true') throw new Error('The color atlas is not active.');
    }
    if (frame === 255) {
      const colorCanvas = await atlas.elementHandle();
      await click(normalTab);
      await waitForAtlas(page, 1536, 1024);
      const changed = await atlas.evaluate((canvas, previous) => canvas !== previous, colorCanvas);
      await colorCanvas.dispose();
      if (!changed || await normalTab.getAttribute('aria-pressed') !== 'true') throw new Error('The normal atlas did not replace the color atlas.');
    }

    const next = Math.round((frame + 1) * 1000 / fps);
    await page.clock.runFor(next - clock);
    clock = next;
    await page.screenshot({ path: join(directory, frameName(frame)) });
    if (frame % fps === fps - 1) console.log(`Recorded ${(frame + 1) / fps}/${seconds}s`);
  }
}

function encodeWithFfmpeg(directory) {
  const args = [
    '-hide_banner', '-loglevel', 'warning', '-y', '-framerate', String(fps), '-i', join(directory, 'frame-%03d.png'),
    '-map', '0:v', '-c:v', 'libvpx-vp9', '-lossless', '1', '-pix_fmt', 'gbrp', '-row-mt', '1', '-cpu-used', '5',
    join(directory, `${name}.webm`),
    '-map', '0:v', '-vf', 'scale=out_color_matrix=bt709', '-c:v', 'libx264', '-preset', 'medium', '-crf', '14',
    '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709',
    '-color_trc', 'bt709', '-movflags', '+faststart', join(directory, `${name}.mp4`),
  ];
  const command = spawnSync('ffmpeg', args, { stdio: 'inherit', windowsHide: true });
  if (command.error) throw command.error;
  if (command.status !== 0) throw new Error(`FFmpeg exited with status ${command.status}.`);
}

async function encodeInChrome(browser, url, directory) {
  const page = await browser.newPage();
  const captureUrl = new URL('/__record/', url).href;
  const media = join(root, 'node_modules', 'mediabunny', 'dist', 'bundles', 'mediabunny.min.mjs');
  const gifenc = join(dirname(fileURLToPath(import.meta.resolve('gifenc'))), 'gifenc.esm.js');
  await page.route(`${captureUrl}**`, async (route) => {
    const file = new URL(route.request().url()).pathname.split('/').at(-1);
    if (file === '') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Demo encoder</title>' });
    if (file === 'media.mjs' || file === 'gif.mjs') {
      return route.fulfill({ contentType: 'text/javascript', path: file === 'media.mjs' ? media : gifenc });
    }
    if (/^frame-\d{3}\.png$/.test(file)) return route.fulfill({ path: join(directory, file) });
    return route.fulfill({ status: 404 });
  });
  await page.goto(captureUrl);
  const files = await page.evaluate(async ({ width, height, fps, seconds }) => {
    const { BufferTarget, CanvasSource, Output, WebMOutputFormat } = await import('./media.mjs');
    const { GIFEncoder, quantize, applyPalette } = await import('./gif.mjs');
    const screen = new OffscreenCanvas(width, height);
    const ctx = screen.getContext('2d', { alpha: false });
    const smaller = new OffscreenCanvas(960, 540);
    const gifCtx = smaller.getContext('2d', { alpha: false, willReadFrequently: true });
    const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
    const frames = new CanvasSource(screen, { codec: 'vp9', bitrate: 12_000_000 });
    output.addVideoTrack(frames, { frameRate: fps });
    const gif = GIFEncoder();
    await output.start();

    for (let i = 0; i < fps * seconds; i++) {
      const response = await fetch(`frame-${String(i).padStart(3, '0')}.png`);
      const image = await createImageBitmap(await response.blob());
      ctx.drawImage(image, 0, 0);
      image.close();
      await frames.add(i / fps, 1 / fps);
      if (i % 2 === 0) {
        gifCtx.drawImage(screen, 0, 0, smaller.width, smaller.height);
        const rgba = gifCtx.getImageData(0, 0, smaller.width, smaller.height).data;
        const palette = quantize(rgba, 256, { format: 'rgb444' });
        const indexed = applyPalette(rgba, palette, 'rgb444');
        const delay = 10 * (Math.round((i + 2) * 100 / fps) - Math.round(i * 100 / fps));
        gif.writeFrame(indexed, smaller.width, smaller.height, { palette, delay, dispose: 1 });
      }
    }
    gif.finish();
    await output.finalize();
    const asBase64 = (data) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(new Blob([data]));
    });
    return { webm: await asBase64(output.target.buffer), gif: await asBase64(gif.bytesView()) };
  }, { width, height, fps, seconds });
  for (const [ext, base64] of Object.entries(files)) {
    await writeFile(join(directory, `${name}.${ext}`), Buffer.from(base64, 'base64'));
  }
  await page.close();
}

const executablePath = await findChromium();
if (!executablePath) throw new Error('System Chrome was not found. Set CHROME_PATH to your Chrome executable.');
console.log(`Using system Chrome: ${executablePath}`);
const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', windowsHide: true }).status === 0;
await build({ root });
await mkdir(release, { recursive: true });
const temp = await mkdtemp(join(release, '.record-demo-'));
let server, browser;
try {
  server = await preview({ root, preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  browser = await chromium.launch({
    executablePath,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'en-US' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await capture(page, url, temp);
  if (errors.length) throw new Error(`The app raised an error during recording: ${errors.join(' | ')}`);
  await page.close();

  if (hasFfmpeg) {
    console.log('Encoding lossless WebM and H.264 MP4 with FFmpeg…');
    encodeWithFfmpeg(temp);
  } else {
    console.log('FFmpeg was not found. Encoding WebM and a 960 × 540 preview GIF with Chrome…');
    await encodeInChrome(browser, url, temp);
  }
  for (const ext of ['webm', hasFfmpeg ? 'mp4' : 'gif']) {
    const output = join(release, `${name}.${ext}`);
    await rename(join(temp, `${name}.${ext}`), output);
    console.log(`${output} (${(await stat(output)).size.toLocaleString('en-US')} bytes, ${seconds.toFixed(2)}s)`);
  }
} finally {
  try {
    await browser?.close();
    await server?.close();
  } finally {
    if (dirname(temp) === release && basename(temp).startsWith('.record-demo-')) {
      await rm(temp, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}
