import { join } from 'node:path';
import { itchFiles, writeZip } from './release-archives.mjs';
import { npmRun, root } from './release-tools.mjs';

npmRun('build:itch', { env: { ...process.env, VITE_EDITION: 'free' } });
await writeZip(join(root, 'release', 'spriteforge-3d-itch.zip'), await itchFiles(join(root, 'dist-itch')));
