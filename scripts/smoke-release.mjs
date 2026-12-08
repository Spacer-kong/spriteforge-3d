import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, extname, join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

export async function findChromium() {
  const candidates = [process.env.CHROME_PATH];
  for (const directory of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]) {
    if (directory) candidates.push(join(directory, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  }
  candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  for (const directory of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) {
    for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome.exe']) {
      candidates.push(join(directory, name));
    }
  }
  try {
    const { chromium } = await import('playwright');
    candidates.push(chromium.executablePath());
  } catch {
    // The project can use system Chrome without installing Playwright.
  }

  for (const candidate of candidates.filter(Boolean)) {
    if (await stat(candidate).then((file) => file.isFile(), () => false)) return candidate;
  }
}

async function waitFor(check, message) {
  const end = Date.now() + 15_000;
  while (Date.now() < end) {
    const result = await check();
    if (result) return result;
    await pause(100);
  }
  throw new Error(message);
}

const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png',
};

export async function smokeRelease(dist) {
  const chrome = await findChromium();
  if (!chrome) return null;
  const temp = resolve(tmpdir());
  const profile = await mkdtemp(join(temp, 'spriteforge-release-'));
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
    const name = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (!/^(?:[\w.-]+|assets\/[\w.-]+)$/.test(name) || !mime[extname(name)]) {
      response.writeHead(404).end();
      return;
    }
    try {
      const content = await readFile(join(dist, name));
      response.writeHead(200, { 'Content-Type': mime[extname(name)] }).end(content);
    } catch {
      response.writeHead(404).end();
    }
  });

  let browser, closed, socket, call;
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    browser = spawn(chrome, [
      '--headless', '--remote-debugging-port=0', '--no-first-run', '--disable-extensions',
      '--enable-unsafe-swiftshader', '--use-angle=swiftshader', `--user-data-dir=${profile}`, 'about:blank',
    ], { stdio: 'ignore', windowsHide: true });
    let launchError;
    browser.on('error', (error) => { launchError = error; });
    closed = new Promise((done) => browser.once('close', done));
    const debuggerPort = await waitFor(async () => {
      if (launchError) throw launchError;
      if (browser.exitCode !== null) throw new Error('Chrome exited before opening DevTools.');
      const info = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
      return info.split('\n')[0];
    }, 'Chrome did not open DevTools.');

    const targets = await fetch(`http://127.0.0.1:${debuggerPort}/json/list`, { signal: AbortSignal.timeout(5_000) });
    const target = (await targets.json()).find((page) => page.type === 'page');
    if (!target) throw new Error('Chrome did not open a tab for the smoke test.');

    socket = new WebSocket(target.webSocketDebuggerUrl);
    await once(socket, 'open', { signal: AbortSignal.timeout(5_000) });
    const errors = [];
    const pending = new Map();
    let id = 0;
    socket.addEventListener('message', ({ data }) => {
      const { id, result, error, method, params } = JSON.parse(data);
      if (id && pending.has(id)) {
        pending.get(id)(error, result);
      } else if (method === 'Runtime.exceptionThrown') {
        errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      } else if (method === 'Runtime.consoleAPICalled' && ['error', 'assert'].includes(params.type)) {
        errors.push(params.args.map((arg) => arg.value ?? arg.description).join(' '));
      } else if (method === 'Log.entryAdded' && params.entry.level === 'error') {
        errors.push(params.entry.text);
      }
    });

    call = (method, params = {}) => new Promise((resolve, reject) => {
      const requestId = ++id;
      const timeout = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error(`Chrome DevTools timed out during ${method}.`));
      }, 6_000);
      pending.set(requestId, (error, result) => {
        clearTimeout(timeout);
        pending.delete(requestId);
        if (error) reject(new Error(error.message));
        else resolve(result);
      });
      socket.send(JSON.stringify({ id: requestId, method, params }));
    });

    for (const command of ['Runtime.enable', 'Log.enable', 'Page.enable']) await call(command);
    const url = `http://127.0.0.1:${server.address().port}/`;
    await call('Page.navigate', { url });
    const evaluate = async (expression) => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
    await waitFor(() => evaluate("Number(document.querySelector('.timeline input')?.value) > 0.02"),
      'The editor did not start its animated preview.');
    await evaluate("document.querySelector('.app-header .export-trigger')?.click()");
    await waitFor(() => evaluate("Boolean(document.querySelector('.atlas-preview canvas')?.width)"),
      'The export dialog did not generate a preview.');
    if (!(await fetch(new URL('og-image.png', url), { signal: AbortSignal.timeout(5_000) })).ok) {
      throw new Error('The share card returned an HTTP error.');
    }
    if (errors.length) throw new Error(`Console errors (${errors.length}): ${errors.join(' | ')}`);
    return { consoleErrors: 0 };
  } finally {
    if (call && socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ id: 999_999, method: 'Browser.close' }));
    }
    socket?.close();
    if (browser) {
      await Promise.race([closed, pause(2500, undefined, { ref: false })]);
      if (browser.exitCode === null && browser.signalCode === null) {
        browser.kill();
        await closed;
      }
    }
    await new Promise((done) => server.close(done));
    if (dirname(resolve(profile)) === temp && basename(profile).startsWith('spriteforge-release-')) {
      await rm(profile, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}
