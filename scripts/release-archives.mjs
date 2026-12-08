import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import JSZip from 'jszip';

export async function itchFiles(buildDir) {
  const files = (await readdir(buildDir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => relative(buildDir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
  if (!files.includes('index.html')) throw new Error('index.html must be at the archive root.');
  const html = await readFile(join(buildDir, 'index.html'), 'utf8');
  const refs = [
    ...Array.from(html.matchAll(/\b(?:src|href|poster)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi), (match) => match[1] ?? match[2] ?? match[3]),
    ...Array.from(html.matchAll(/<meta\s+(?:property|name)=["'](?:og:image|twitter:image)["']\s+content=["']([^"']+)["']/gi),
      (match) => match[1]),
  ];
  if (!refs.some((ref) => ref.startsWith('./assets/') && ref.endsWith('.js'))) {
    throw new Error('Could not find a relative app bundle in index.html.');
  }
  for (const ref of refs) {
    if (!ref.startsWith('./') || !files.includes(decodeURIComponent(ref.slice(2).split(/[?#]/, 1)[0]))) {
      throw new Error(`Invalid asset reference in index.html: ${ref}`);
    }
  }
  console.log(`Validated ${refs.length} relative HTML references.`);
  return Promise.all(files.map(async (file) => [file, await readFile(join(buildDir, file))]));
}

export async function writeZip(output, entries) {
  const zip = new JSZip();
  for (const [file, contents] of entries) zip.file(file, contents, { createFolders: false });
  const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const archive = await JSZip.loadAsync(bytes, { checkCRC32: true });
  if (Object.keys(archive.files).length !== entries.length || entries.some(([file]) => !archive.file(file))) {
    throw new Error(`ZIP contents did not match the build: ${output}`);
  }
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, output);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log(`ZIP: ${output} (${bytes.length.toLocaleString('en-US')} bytes, ${(bytes.length / 1024).toFixed(1)} KiB)`);
}
