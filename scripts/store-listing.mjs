import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const storeFiles = [
  ['cover-630x500.png', 'Cover image'],
  ['shot-1-workbench.png', 'Classic RPG workbench'],
  ['shot-2-presets-gameboy.png', 'GameBoy 1989 preset'],
  ['shot-3-8dir-atlas.png', '8-direction color atlas'],
  ['shot-4-normal-and-debug.png', 'Matching normal atlas'],
  ['preview-loop.gif', 'Animated preview for the description'],
];

export function section(source, title, level = '##') {
  const lines = source.split(/\r?\n/);
  const start = lines.indexOf(`${level} ${title}`);
  if (start < 0) throw new Error(`Missing ${title} in LAUNCH_KIT.md.`);
  const end = lines.findIndex((line, index) => index > start && line.startsWith(level + ' '));
  return lines.slice(start + 1, end < 0 ? lines.length : end).join('\n');
}

export function field(source, title) {
  const lines = source.split('\n');
  const start = lines.findIndex((line) => line.trim() === `**${title}**`);
  if (start < 0) throw new Error(`Missing ${title} in LAUNCH_KIT.md.`);
  const content = lines.slice(start + 1).join('\n').trim();
  if (content.startsWith('>')) {
    return content.split(/\n(?!>)/, 1)[0].split('\n').map((line) => line.replace(/^> ?/, '')).join('\n').trim();
  }
  return content.split('\n', 1)[0];
}

export const htmlEscape = (value) => String(value).replace(/[&<>"']/g, (character) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]
));

function descriptionHtml(markdown) {
  const inline = (value) => htmlEscape(value)
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
  return markdown.split('\n\n').map((block) => {
    if (block.startsWith('### ')) return `<h2>${inline(block.slice(4))}</h2>`;
    const list = (prefix, tag) => `<${tag}>${block.split('\n').map((line) => `<li>${inline(line.replace(prefix, ''))}</li>`).join('')}</${tag}>`;
    if (block.startsWith('- ')) return list(/^- /, 'ul');
    if (block.startsWith('1. ')) return list(/^\d+\. /, 'ol');
    return `<p>${inline(block)}</p>`;
  }).join('\n');
}

export function itchListing(kit) {
  const source = section(kit, 'itch.io');
  const fields = ['Title', 'One-line summary', 'Classification', 'Kind of project', 'Base price', 'Early-bird sale', 'Suggested tags']
    .map((name) => [name === 'One-line summary' ? 'Short description' : name, field(source, name).replaceAll('`', '')]);
  const description = field(source, 'Description');
  return { fields, description, html: descriptionHtml(description) };
}

export async function writeItchGuide(directory, listing) {
  const guide = `# SpriteForge 3D Pro · itch.io listing guide

## Project fields

| Field | Recommended value |
| --- | --- |
${listing.fields.map(([name, value]) => `| ${name} | ${value} |`).join('\n')}

Use the base price for the downloadable product. In Sales & Bundles, schedule
a 25% discount from launch through day 14 for a $9 early-bird price.
[itch.io sale setup](https://itch.io/docs/creators/sales)

## Upload order

1. Upload [spriteforge-3d-pro-offline.zip](../spriteforge-3d-pro-offline.zip) as the main paid download.
2. Upload [spriteforge-3d-pro-itch.zip](../spriteforge-3d-pro-itch.zip) as an optional self-hosted static build.
3. Set [cover-630x500.png](cover-630x500.png) as the cover. Add the four screenshots in numbered order.
4. Upload [preview-loop.gif](preview-loop.gif) in the description editor after the opening paragraph.

| File | Use |
| --- | --- |
${storeFiles.map(([file, use]) => `| [${file}](${file}) | ${use} |`).join('\n')}

## English description

${listing.description}

## HTML source for the description editor

Paste this block into the description editor's HTML view. Insert the uploaded
GIF after the opening paragraph.

\`\`\`html
${listing.html}
\`\`\`
`;
  await writeFile(join(directory, 'itch-page-guide.md'), guide);
}
