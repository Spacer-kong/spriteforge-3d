import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import JSZip from 'jszip';
import { checked, launchKit, liveSite, npmRun, root, run } from './release-tools.mjs';
import { checkMainCanvas } from './smoke-canvas.mjs';
import { findChromium } from './smoke-release.mjs';
import { itchListing, storeFiles, writeItchGuide } from './store-listing.mjs';

const release = join(root, 'release');
const output = join(release, 'itch-store');
const viewport = { width: 1280, height: 720 };
const fps = 10;
const framesPerShot = 16;
const filenames = storeFiles.map(([name]) => name);
const framePath = (directory, frame) => join(directory, `frame-${String(frame).padStart(3, '0')}.png`);

async function knightImage(page) {
  return page.locator('.canvas-host canvas').evaluate((canvas) => new Promise((resolve, reject) => {
    requestAnimationFrame(() => {
      const gl = canvas.getContext('webgl2');
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const flipped = new Uint8ClampedArray(pixels.length);
      let left = width, right = -1, top = height, bottom = -1;
      for (let y = 0; y < height; y++) {
        const start = (height - y - 1) * width * 4;
        flipped.set(pixels.subarray(start, start + width * 4), y * width * 4);
        for (let x = 0; x < width; x++) {
          if (pixels[start + x * 4 + 3] === 0) continue;
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      }
      if (right - left < 32 || bottom - top < 32 || right - left >= width - 1) {
        reject(new Error('Could not isolate a visible knight on the transparent canvas.'));
        return;
      }
      const cropped = document.createElement('canvas');
      cropped.width = right - left + 1;
      cropped.height = bottom - top + 1;
      cropped.getContext('2d').putImageData(new ImageData(flipped, width, height), -left, -top);
      resolve(cropped.toDataURL('image/png'));
    });
  }));
}

async function drawCover(browser, path, raw, pixel) {
  const page = await browser.newPage({ viewport: { width: 630, height: 500 } });
  try {
    await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8">
<style>
*{box-sizing:border-box}body{margin:0;width:630px;height:500px;background:#10141c;color:#f5f6f1;font-family:"Segoe UI",Arial,sans-serif}
main{height:100%;padding:31px 34px 24px;border-top:5px solid #c3f47e;background:radial-gradient(ellipse at 85% 0%,#263329 0%,transparent 57%),#10141c}
h1{font-size:48px;line-height:1.08;margin:0;font-weight:800;letter-spacing:-2.2px}
h1 span{font-size:19px;letter-spacing:0;vertical-align:middle;color:#111810;background:#c3f47e;padding:5px 9px;border-radius:4px;margin-left:5px}
p{margin:10px 0 19px;color:#d4dddf;font-size:21px;font-weight:600}
.comparison{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:18px}
figure{margin:0;border:1px solid #34404c;border-radius:8px;overflow:hidden;background:#141e29}
figure:nth-child(2){border-color:#526c42;background:#18251e}
.sprite{height:251px;padding:19px 14px 12px;display:grid;place-items:center;background-image:linear-gradient(#b3ccd812 1px,transparent 1px),linear-gradient(90deg,#b3ccd812 1px,transparent 1px);background-size:18px 18px;background-position:center}
img{display:block;width:100%;height:100%;min-height:0;max-height:215px;object-fit:contain;filter:drop-shadow(0 7px 10px #070a0ca6)}
figure:nth-child(2) img{image-rendering:pixelated}
figcaption{padding:9px 12px;min-height:36px;border-top:1px solid #ffffff1a;color:#d1dde2;font:700 12px/1.4 Consolas,monospace;letter-spacing:1px}
figure:nth-child(2) figcaption{color:#c3f47e}
.arrow{position:absolute;inset:110px auto auto 50%;transform:translateX(-50%);display:grid;place-items:center;width:33px;height:33px;border:1px solid #9bc365;border-radius:50%;color:#d3ffa2;background:#223022;font-size:21px;font-weight:700}
footer{margin-top:18px;color:#baccb5;font-size:14px;font-weight:650;letter-spacing:.25px}
</style><main>
<h1>SpriteForge 3D <span>Pro</span></h1>
<p>3D .GLB → Pixel Sprites &amp; Normal Maps</p>
<div class="comparison">
<figure><div class="sprite"><img alt="Unstyled knight render" src="${raw}"></div><figcaption>3D PREVIEW</figcaption></figure>
<figure><div class="sprite"><img alt="Classic RPG pixel knight" src="${pixel}"></div><figcaption>PIXEL SPRITE</figcaption></figure>
<span class="arrow" aria-hidden="true">→</span>
</div>
<footer>Single-file offline app · One-time purchase</footer>
</main></html>`);
    await page.locator('img').evaluateAll((images) => Promise.all(images.map((image) => image.decode())));
    const footer = await page.locator('footer').boundingBox();
    assert.ok(footer && footer.y + footer.height < 500, 'Cover contents overflow the canvas.');
    await page.screenshot({ path });
  } finally {
    await page.close();
  }
}

async function verifyPng(file, width, height) {
  const png = await readFile(file);
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [width, height], basename(file));
}

async function renderStoreShots(browser, directory, html) {
  const page = await browser.newPage({ viewport, locale: 'en-US', offline: true });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'assert') errors.push(message.text());
  });
  const button = (name) => page.getByRole('button', { name, exact: true });
  try {
    await page.clock.install();
    await page.goto(pathToFileURL(html).href);
    await checkMainCanvas(page);
    assert.equal(await page.locator('.brand-pro').textContent(), 'PRO');
    await page.addStyleTag({ content: `
      * { scrollbar-width: none !important; }
      .debug-indicator, .stage-help { display: none !important; }
      .export-dialog { width: min(1090px, calc(100% - 40px)); }
      .atlas-preview { height: 390px; }
    ` });
    await page.getByRole('slider', { name: 'Zoom', exact: true }).evaluate((slider) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(slider, '1.35');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await button('Clean Raw').click();
    await page.getByRole('combobox', { name: 'Resolution', exact: true }).selectOption('256');
    await page.locator('.right-panel').evaluate((panel) => { panel.scrollTop = 0; });
    const raw = await knightImage(page);

    let frame = 0;
    let pixel;
    for (const [index, style] of ['Classic RPG', 'GameBoy 1989'].entries()) {
      await button(style).click();
      assert.equal(await button(style).getAttribute('aria-pressed'), 'true');
      await checkMainCanvas(page);
      assert.equal(await page.locator('dialog[open], .stage-notice').count(), 0);
      if (index === 0) pixel = await knightImage(page);
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 160));
      const first = frame;
      for (let i = 0; i < framesPerShot; i++) {
        await page.clock.runFor(1000 / fps);
        await page.screenshot({ path: framePath(directory, frame++) });
      }
      await page.clock.resume();
      await copyFile(framePath(directory, first + 5), join(directory, filenames[index + 1]));
    }

    await button('HD Pixel').click();
    await button('Export sprites').click();
    const dialog = page.getByRole('dialog', { name: 'Export sprites' });
    await dialog.getByRole('combobox', { name: 'Directions', exact: true }).selectOption('8');
    await dialog.getByRole('checkbox', { name: 'Normal map', exact: true }).check();
    const atlas = dialog.locator('.atlas-preview canvas[width="1536"][height="1024"]');
    for (const [index, tab] of ['Color atlas', 'Normal atlas'].entries()) {
      const previous = index ? await atlas.elementHandle() : null;
      await button(tab).click();
      assert.equal(await button(tab).getAttribute('aria-pressed'), 'true');
      await atlas.waitFor();
      if (previous) {
        assert.ok(await atlas.evaluate((canvas, color) => canvas !== color, previous));
        await previous.dispose();
      }
      const rows = await atlas.evaluate((canvas, normal) => Array.from({ length: 8 }, (_, row) => {
        const pixels = canvas.getContext('2d').getImageData(0, row * 128, canvas.width, 128).data;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] === 255 && (!normal || (pixels[i + 2] > 150 && pixels[i + 2] > pixels[i + 1]))) return true;
        }
        return false;
      }), index === 1);
      assert.ok(rows.every(Boolean), `${tab} has an empty direction.`);
      assert.equal(await page.locator('dialog[open]').count(), 1);
      assert.equal(await dialog.locator('.export-progress, .export-error').count(), 0);
      const bounds = await dialog.boundingBox();
      assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= viewport.height);
      assert.ok(await dialog.evaluate((element) => element.scrollHeight <= element.clientHeight + 1), 'Export dialog is vertically clipped.');
      await page.mouse.move(10, 10);
      const shot = join(directory, filenames[index + 3]);
      await page.screenshot({ path: shot });
      for (let i = 0; i < framesPerShot; i++) await copyFile(shot, framePath(directory, frame++));
    }
    assert.deepEqual(errors, []);
    return { raw, pixel };
  } finally {
    await page.close();
  }
}

async function createGif(directory) {
  const output = join(directory, filenames[5]);
  for (const width of [960, 832, 704]) {
    checked(run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-framerate', String(fps), '-i', join(directory, 'frame-%03d.png'),
      '-filter_complex_threads', '1', '-filter_complex',
      `scale=${width}:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`,
      '-loop', '0', output,
    ]), 'FFmpeg preview GIF');
    if ((await stat(output)).size < 3_000_000) {
      const bytes = await readFile(output);
      const loop = bytes.indexOf('NETSCAPE2.0');
      assert.ok(loop !== -1 && bytes.readUInt16LE(loop + 13) === 0, 'Expected an infinitely repeating GIF.');
      assert.equal(bytes.readUInt16LE(6), width);
      assert.equal(bytes.readUInt16LE(8), width * 9 / 16);
      return;
    }
  }
  throw new Error('Preview GIF exceeded 3 MB.');
}

const executablePath = await findChromium();
if (!executablePath) throw new Error('System Chrome not found. Set CHROME_PATH.');
checked(run('ffmpeg', ['-version'], { stdio: 'ignore' }), 'FFmpeg availability');
npmRun('package:pro');
await mkdir(release, { recursive: true });
const temp = await mkdtemp(join(release, '.store-assets-'));
let browser;
try {
  const packed = await JSZip.loadAsync(await readFile(join(release, 'spriteforge-3d-pro-offline.zip')), { checkCRC32: true });
  const html = join(temp, 'SpriteForge3D-Pro.html');
  await writeFile(html, await packed.file('SpriteForge3D-Pro.html').async('nodebuffer'));
  browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const { raw, pixel } = await renderStoreShots(browser, temp, html);
  await drawCover(browser, join(temp, filenames[0]), raw, pixel);
  await browser.close();
  browser = undefined;

  await verifyPng(join(temp, filenames[0]), 630, 500);
  await Promise.all(filenames.slice(1, 5).map((name) => verifyPng(join(temp, name), viewport.width, viewport.height)));
  await createGif(temp);
  const kit = await readFile(launchKit, 'utf8');
  await writeItchGuide(temp, itchListing(kit.replaceAll('[LIVE_URL]', liveSite(kit))));
  await mkdir(output, { recursive: true });
  for (const file of [...filenames, 'itch-page-guide.md']) {
    const destination = join(output, file);
    await rename(join(temp, file), destination);
    console.log(`${destination} (${(await stat(destination)).size.toLocaleString('en-US')} bytes)`);
  }
} finally {
  await browser?.close();
  if (dirname(temp) === release && basename(temp).startsWith('.store-assets-')) {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

npmRun('launch:hub', { args: ['--no-open'] });
