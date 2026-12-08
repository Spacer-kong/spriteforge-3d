import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import JSZip from 'jszip';
import { checkMainCanvas } from './smoke-canvas.mjs';
import { findChromium } from './smoke-release.mjs';

async function browserForSmoke() {
  const executablePath = await findChromium();
  if (!executablePath) throw new Error('Install Chrome or set CHROME_PATH to verify the release.');
  return chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
}

function browserErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'assert') errors.push(message.text());
  });
  return errors;
}

function button(scope, name) {
  return scope.getByRole('button', { name, exact: true });
}

async function openExport(page) {
  await button(page, 'Export sprites').click();
  const dialog = page.getByRole('dialog', { name: 'Export sprites' });
  await dialog.getByRole('combobox', { name: 'FPS', exact: true }).selectOption('6');
  return dialog;
}

async function download(page, trigger, extension) {
  const [file] = await Promise.all([page.waitForEvent('download'), trigger.click()]);
  assert.ok(file.suggestedFilename().endsWith(extension), file.suggestedFilename());
  assert.equal(await file.failure(), null);
  return readFile(await file.path());
}

function pngSize(bytes) {
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

export async function smokeFree(root, checkoutUrl) {
  const server = await preview({ root, preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  let browser;
  try {
    browser = await browserForSmoke();
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = browserErrors(page);
    assert.equal((await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`)).status(), 200);
    await checkMainCanvas(page);
    assert.equal(await page.locator('.brand-pro').count(), 0);
    const feedback = new URL(await page.getByRole('link', { name: 'Feedback', exact: true }).getAttribute('href'));
    assert.equal(feedback.searchParams.get('template'), 'feedback.md');
    assert.match(feedback.searchParams.get('body'), /Steps to reproduce/);
    const dialog = await openExport(page);
    assert.deepEqual(pngSize(await download(page, button(dialog, 'Download PNG'), '.png')), [384, 64]);
    const gif = await download(page, button(dialog, 'Export GIF'), '.gif');
    assert.equal(gif.subarray(0, 6).toString(), 'GIF89a');

    await dialog.getByRole('combobox', { name: 'Directions', exact: true }).selectOption('8');
    await dialog.getByRole('checkbox', { name: 'Normal map', exact: true }).check();
    await button(dialog, 'Normal atlas').click();
    await dialog.locator('.atlas-preview canvas[width="384"][height="512"]').waitFor();
    await dialog.getByRole('button', { name: /^Download ZIP/ }).click();
    const upgrade = page.getByRole('dialog', { name: 'Upgrade to SpriteForge 3D Pro' });
    await upgrade.waitFor();
    assert.equal(await upgrade.locator('input').count(), 0);
    if (checkoutUrl) {
      const purchase = upgrade.getByRole('link', { name: 'Get Pro on itch.io' });
      assert.equal(await purchase.getAttribute('href'), checkoutUrl);
      assert.equal(await purchase.getAttribute('target'), '_blank');
    } else {
      assert.ok(await button(upgrade, 'itch.io listing coming soon').isDisabled());
    }
    assert.deepEqual(errors, []);
    return 'free PNG and GIF downloaded; Pro previews work, ZIP opens the itch.io upgrade';
  } finally {
    await browser?.close();
    await server.close();
  }
}

export async function smokeOffline(zipFile) {
  const archive = await JSZip.loadAsync(await readFile(zipFile), { checkCRC32: true });
  assert.deepEqual(Object.keys(archive.files).sort(), ['README.txt', 'SpriteForge3D-Pro.html']);
  const tempRoot = resolve(tmpdir());
  const temp = await mkdtemp(join(tempRoot, 'spriteforge-offline-'));
  let browser;
  try {
    const filename = join(temp, 'SpriteForge3D-Pro.html');
    await writeFile(filename, await archive.file('SpriteForge3D-Pro.html').async('nodebuffer'));
    const url = pathToFileURL(filename).href;
    browser = await browserForSmoke();
    const context = await browser.newContext({ offline: true, viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const errors = browserErrors(page);
    const requests = [];
    page.on('request', (request) => {
      if (request.url() !== url && !/^(?:data|blob):/.test(request.url())) requests.push(request.url());
    });
    await page.goto(url);
    const { width, height } = await checkMainCanvas(page);
    assert.equal(await page.locator('.brand-pro').textContent(), 'PRO');
    const dialog = await openExport(page);
    await dialog.getByRole('combobox', { name: 'Directions', exact: true }).selectOption('8');
    await dialog.getByRole('combobox', { name: 'JSON format', exact: true }).selectOption('godot');
    await dialog.getByRole('checkbox', { name: 'Normal map', exact: true }).check();
    assert.equal(await dialog.locator('.pro-badge, .unlock-pro').count(), 0);
    assert.doesNotMatch(await dialog.locator('select option').allTextContents().then((labels) => labels.join(' ')), /\bPRO\b/);
    await button(dialog, 'Normal atlas').click();
    const normal = dialog.locator('.atlas-preview canvas[width="384"][height="512"]');
    const rows = await normal.evaluate((canvas) => Array.from({ length: 8 }, (_, row) => {
      const pixels = canvas.getContext('2d').getImageData(0, row * 64, canvas.width, 64).data;
      return pixels.some((value, index) => index % 4 === 3 && value === 255);
    }));
    assert.ok(rows.every(Boolean), 'The normal atlas has an empty direction');
    const bytes = await download(page, button(dialog, 'Download ZIP'), '.zip');
    const sprites = await JSZip.loadAsync(bytes, { checkCRC32: true });
    const colorFile = sprites.file(/_sheet\.png$/)[0];
    const normalFile = sprites.file(/_normal\.png$/)[0];
    const metadataFile = sprites.file(/\.json$/)[0];
    const color = await colorFile.async('nodebuffer');
    const normals = await normalFile.async('nodebuffer');
    assert.deepEqual(pngSize(color), [384, 512]);
    assert.deepEqual(pngSize(normals), [384, 512]);
    assert.ok(!color.equals(normals), 'Color and normal sheets must be distinct');
    const metadata = JSON.parse(await metadataFile.async('string'));
    assert.equal(metadata.meta.directions, 8);
    assert.equal(metadata.meta.normalMap, normalFile.name);
    assert.equal(Object.keys(metadata.frames).length, 48);
    assert.equal(metadata.animations.length, 8);
    assert.deepEqual(requests, [], 'The offline edition requested another file or network resource');
    assert.deepEqual(errors, [], 'Offline console errors');
    return `file:// with network disabled, console errors = 0, external requests = 0, ${width} × ${height} canvas, 8-direction color/normal PNGs and Godot JSON downloaded (384 × 512, 48 frames)`;
  } finally {
    await browser?.close();
    if (dirname(temp) === tempRoot && basename(temp).startsWith('spriteforge-offline-')) {
      await rm(temp, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}
