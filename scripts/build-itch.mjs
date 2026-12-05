import { build } from 'vite';

process.env.BUILD_TARGET = 'itch';
await build({ build: { outDir: 'dist-itch' } });
