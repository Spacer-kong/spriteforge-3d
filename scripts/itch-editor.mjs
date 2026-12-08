import { setTimeout as pause } from 'node:timers/promises';

const titleSelectors = '#game_title, input[name="game[title]"], input[name="title"]';

async function firstVisible(locators) {
  for (const locator of locators) {
    for (const item of await locator.all()) {
      if (await item.isVisible() && await item.isEnabled()) return item;
    }
  }
  return null;
}

export async function onItchEditor(page) {
  const url = URL.canParse(page.url()) ? new URL(page.url()) : null;
  return url?.origin === 'https://itch.io' && /^\/game\/(?:new|edit\/\d+)\/?$/.test(url.pathname) &&
    Boolean(await firstVisible([page.getByRole('textbox', { name: /^title\b/i }), page.locator(titleSelectors)]));
}

async function fill(page, label, selector, value) {
  const control = await firstVisible([page.getByLabel(label), page.locator(selector)]);
  if (!control || !await control.isEditable()) throw new Error('Editable control not found.');
  await control.fill(value, { timeout: 3000 });
}

async function choose(page, caption, selector, option) {
  const selects = [page.getByRole('combobox', { name: caption }), page.locator(selector)];
  for (const candidates of selects) {
    for (const select of await candidates.all()) {
      if (!await select.isVisible()) continue;
      const item = (await select.locator('option').allTextContents()).find((label) => option.test(label.trim()));
      if (item) {
        await select.selectOption({ label: item }, { timeout: 3000 });
        return;
      }
    }
  }
  const radio = await firstVisible([page.getByRole('radio', { name: option })]);
  if (radio) {
    await radio.check({ timeout: 3000 });
    return;
  }
  throw new Error('Requested option not found.');
}

async function describe(page, html, text) {
  const rich = '[contenteditable="true"].redactor-editor, [contenteditable="true"].ql-editor, [contenteditable="true"][role="textbox"]';
  const editor = await firstVisible([
    page.getByLabel(/^description\b/i).and(page.locator('[contenteditable="true"]')),
    page.locator(rich),
    page.frameLocator('iframe[title*="rich text" i], iframe[id$="_ifr"]').first().locator('body[contenteditable="true"]'),
  ]);
  if (editor) {
    await editor.evaluate((element, markup) => {
      element.focus();
      const range = document.createRange();
      range.selectNodeContents(element);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      if (!document.execCommand('insertHTML', false, markup)) {
        element.innerHTML = markup;
        element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
      }
      element.blur();
    }, html);
    if (await editor.getByRole('link', { name: /try spriteforge 3d free online/i }).count()) return;
    throw new Error('Rich description could not be verified.');
  }
  await fill(page, /^description\b/i, 'textarea[name="game[description]"], textarea#game_description', text);
}

async function tag(page, tags) {
  const widget = await firstVisible([page.locator('.tag_input .selectize-input input, .tags_input .selectize-input input, [class*="tags"] .selectize-input input, [class*="tag"] .ts-control input')]);
  if (!widget) {
    await fill(page, /^tags\b/i, 'input[name="game[tags]"], textarea[name="game[tags]"], #game_tags', tags);
    return;
  }
  for (const name of tags.split(',').map((name) => name.trim())) {
    if (await widget.locator('..').getByText(name, { exact: true }).count()) continue;
    await widget.fill(name, { timeout: 3000 });
    await widget.press('Enter', { timeout: 3000 });
    if (await widget.inputValue()) throw new Error('Tag was not committed.');
  }
}

async function upload(page, label, selector, files) {
  const inputs = await page.locator(selector).all();
  if (inputs.length === 1) {
    const [input] = inputs;
    if (await input.getAttribute('multiple') !== null) await input.setInputFiles(files, { timeout: 5000 });
    else for (const file of files) await input.setInputFiles(file, { timeout: 5000 });
    return;
  }
  const clicker = async () => {
    const trigger = await firstVisible([page.getByRole('button', { name: label }), page.getByText(label, { exact: false }).and(page.locator('label, a.button'))]);
    if (!trigger) throw new Error('Upload control not found.');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 4500 }),
      trigger.click({ timeout: 3500 }),
    ]);
    return chooser;
  };
  const chooser = await clicker();
  if (chooser.isMultiple()) await chooser.setFiles(files);
  else {
    await chooser.setFiles(files[0]);
    for (const file of files.slice(1)) await (await clicker()).setFiles(file);
  }
}

export async function prepareItchEditor(page, listing) {
  const issues = [];
  const active = new Set();
  const onRequest = (request) => {
    if (['fetch', 'xhr'].includes(request.resourceType()) && ['POST', 'PATCH', 'PUT'].includes(request.method())) active.add(request);
  };
  const onEnd = (request) => active.delete(request);
  page.on('request', onRequest);
  page.on('requestfinished', onEnd);
  page.on('requestfailed', onEnd);
  async function attempt(name, action, success = '已填写') {
    try {
      await action();
      console.log(`✓ ${name} ${success}`);
    } catch {
      issues.push(name);
      console.log(`⚠ ${name} 未能确认，请在建项页手动补填或上传。`);
    }
  }
  try {
    await attempt('Title', () => fill(page, /^title\b/i, titleSelectors, listing.title));
    await attempt('Short description', () => fill(page, /^short (?:description|text)\b/i,
      'input[name="game[short_text]"], #game_short_text, input[name="game[short_description]"]', listing.short));
    await attempt('Description', () => describe(page, listing.html, listing.description));
    await attempt('Tags', () => tag(page, listing.tags));
    await attempt('Classification · Tool', () => choose(page, /classification/i,
      'select[name*="classification"], select[id*="classification"]', /^tools?$/i));
    await attempt('Kind of project · Downloadable', () => choose(page, /kind of (?:project|game)|project type/i,
      'select[name*="kind"], select[id*="kind"], select[name="game[type]"]', /^downloadable\b/i));
    await attempt('Pricing · Paid', () => choose(page, /pricing/i,
      'select[name*="pricing"], select[id*="pricing"]', /^paid\b/i));
    await attempt('Base price · $12', () => fill(page, /minimum price|base price|^price\b|\bUSD\b/i,
      'input[name="game[min_price]"]:not([type="hidden"]), input[name="game[price]"]:not([type="hidden"]), input[id*="min_price"]:not([type="hidden"]), input[placeholder="0.00"]', listing.price));
    await attempt('Cover', () => upload(page, /(?:upload|choose|add) (?:a )?cover/i,
      'input[type="file"][name*="cover"], input[type="file"][id*="cover"], .cover_upload input[type="file"]', [listing.cover]), '已送入上传控件');
    await attempt('Screenshots + GIF', () => upload(page, /(?:upload|add|choose) (?:a )?screenshots?/i,
      'input[type="file"][name*="screenshot"], input[type="file"][id*="screenshot"], .screenshot_upload input[type="file"], .screenshots input[type="file"]', listing.screens), '已送入上传控件');
    await attempt('Pro ZIP files', () => upload(page, /^(?:upload|add|choose) (?:a )?files?\b/i,
      'input[type="file"][name="upload[file]"], input[type="file"][name="uploads[]"], input[type="file"][id*="upload_file"], .game_uploads input[type="file"], .uploads input[type="file"][name*="file"]', listing.zips), '已送入上传控件');
    for (let tick = 0; active.size && tick < 60; tick++) await pause(500);
    if (active.size) issues.push('仍在进行的上传，请等待网页进度结束');
    return issues;
  } finally {
    page.off('request', onRequest);
    page.off('requestfinished', onEnd);
    page.off('requestfailed', onEnd);
  }
}
