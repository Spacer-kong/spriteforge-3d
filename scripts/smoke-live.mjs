import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { liveSite, root } from './release-tools.mjs';
import { findChromium } from './smoke-release.mjs';
import { checkMainCanvas } from './smoke-canvas.mjs';

const { values } = parseArgs({ options: {
  url: { type: 'string' },
  local: { type: 'boolean' },
  itch: { type: 'string' },
} });
if (values.local && values.url) throw new Error('Choose either --local or --url.');
const executablePath = await findChromium();
if (!executablePath) throw new Error('System Chrome was not found. Set CHROME_PATH.');

let server, browser;
try {
  let url = values.url ?? liveSite();
  if (values.local) {
    server = await preview({ root, preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  }
  browser = await chromium.launch({
    executablePath,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'assert') errors.push(message.text());
  });
  const response = await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  if (response?.status() !== 200) throw new Error(`Expected HTTP 200 for ${url}, got ${response?.status() ?? 'no response'}.`);
  const { width, height, foreground } = await checkMainCanvas(page);
  if (values.itch) {
    if (await page.locator('.brand-pro').count()) throw new Error('Expected the Free edition.');
    await page.getByRole('link', { name: 'Feedback', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Export sprites', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Export sprites', exact: true });
    await dialog.getByRole('combobox', { name: 'Directions', exact: true }).selectOption('8');
    await dialog.getByRole('button', { name: /^Download ZIP/ }).click();
    const purchase = page.getByRole('link', { name: 'Get Pro on itch.io', exact: true });
    if (await purchase.getAttribute('href') !== values.itch || await purchase.getAttribute('target') !== '_blank') {
      throw new Error('The Free edition does not link to the intended itch.io listing.');
    }
    if (!values.local) {
      const store = await page.context().request.get(values.itch, { maxRedirects: 0, timeout: 20_000 });
      if (store.status() !== 200) throw new Error(`Public itch.io listing returned HTTP ${store.status()}.`);
    }
    console.log(`PASS Free edition, Feedback, locked 8-direction download and exact itch.io upgrade link${values.local ? '' : ' (HTTP 200)'}.`);
  }
  if (errors.length) throw new Error(`Console errors (${errors.length}): ${errors.join(' | ')}`);
  console.log(`PASS ${response.url()} HTTP 200; console errors = 0; canvas ${width} × ${height}; ${foreground} colored opaque pixels.`);
} finally {
  await browser?.close();
  await server?.close();
}
