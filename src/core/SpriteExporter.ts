import { AppError } from '../i18n/errors';
import { hasStoredProLicense, requiresPro } from './license';
import type { ExportKind } from './license';
import type { AnimationClipMeta, ExportParams, PixelResolution } from '../store/useEditorStore';
import type { IPixelEngine } from '../types/engine';

export interface AtlasRequest {
  modelName: string;
  clip: AnimationClipMeta;
  clipIndex: number;
  resolution: PixelResolution;
  fps: ExportParams['fps'];
  directions: ExportParams['directions'];
  yawDeg: number;
  includeNormalMap: boolean;
}

interface ExportJob {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}

export interface SpriteAtlas {
  color: HTMLCanvasElement;
  normal: HTMLCanvasElement | null;
  size: PixelResolution;
  framesPerDirection: number;
  angles: number[];
  fps: ExportParams['fps'];
  clipName: string;
  baseName: string;
}

export interface GifSettings {
  direction: number;
  scale: 1 | 2 | 4;
  background: 'transparent' | 'dark';
}

const pauseForUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function reportProgress(total: number, job: ExportJob) {
  let lastYield = performance.now();
  return async (done: number) => {
    job.signal?.throwIfAborted();
    if (done === 0 || done === total || performance.now() - lastYield >= 12) {
      job.onProgress?.(done / total);
      await pauseForUi();
      job.signal?.throwIfAborted();
      lastYield = performance.now();
    }
  };
}

function filePart(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, '_').replace(/\p{Cc}/gu, '_').trim().replace(/[. ]+$/, '') || 'sprite';
}

function atlasCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { colorSpace: 'srgb', willReadFrequently: true });
  if (!context) throw new AppError('errorCanvas');
  context.imageSmoothingEnabled = false;
  return context;
}

export async function createSpriteAtlas(
  engine: Pick<IPixelEngine, 'captureFrame'>,
  request: AtlasRequest,
  job: ExportJob = {},
): Promise<SpriteAtlas> {
  const { clip, clipIndex, fps, directions, resolution: size, yawDeg, includeNormalMap } = request;
  const framesPerDirection = Math.max(1, Math.round(clip.duration * fps));
  const angles = Array.from({ length: directions }, (_, index) =>
    ((yawDeg + index * 360 / directions) % 360 + 360) % 360);
  const width = size * framesPerDirection;
  const height = size * directions;
  const passes = includeNormalMap ? 2 : 1;
  if (width > 32767 || width * height * passes > 64 * 1024 * 1024) {
    throw new AppError('errorAtlasBudget');
  }

  const report = reportProgress(framesPerDirection * directions, job);
  await report(0);
  const color = atlasCanvas(width, height);
  const normal = includeNormalMap ? atlasCanvas(width, height) : null;
  const image = color.createImageData(size, size);
  let done = 0;

  for (const [row, yaw] of angles.entries()) {
    for (let column = 0; column < framesPerDirection; column++) {
      const options = { clipIndex, timeSeconds: column / fps, yawDeg: yaw };
      const pixels = engine.captureFrame({ ...options, mode: 'pixelated' });
      if (pixels.width !== size || pixels.height !== size) throw new AppError('errorResolutionChanged');
      image.data.set(pixels.rgba);
      color.putImageData(image, column * size, row * size);
      if (normal) {
        image.data.set(engine.captureFrame({ ...options, mode: 'normal' }).rgba);
        normal.putImageData(image, column * size, row * size);
      }
      await report(++done);
    }
  }

  return {
    color: color.canvas, normal: normal?.canvas ?? null, size, framesPerDirection, angles, fps,
    clipName: clip.name,
    baseName: `${filePart(request.modelName)}_${filePart(clip.name)}`,
  };
}

export function createAtlasMetadata(atlas: SpriteAtlas, format: ExportParams['atlasFormat']) {
  const { framesPerDirection, angles, size, fps, baseName } = atlas;
  const duration = Math.round(1000 / fps);
  const prefix = atlas.clipName.toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'clip';
  const digits = Math.max(2, String(framesPerDirection - 1).length);
  const names = angles.map((_, row) => Array.from({ length: framesPerDirection }, (_, column) =>
    `${prefix}_dir${row}_${String(column).padStart(digits, '0')}`));
  const image = `${baseName}_sheet.png`;
  const meta = {
    app: 'SpriteForge 3D', image,
    ...(atlas.normal ? { normalMap: `${baseName}_normal.png` } : {}),
    size: { w: atlas.color.width, h: atlas.color.height },
    fps, directions: angles.length, angles,
  };
  const frames = Object.fromEntries(names.flatMap((row, y) => row.map((name, x) => {
    const frame = { x: x * size, y: y * size, w: size, h: size };
    if (format === 'phaser') {
      return [name, {
        frame, duration, rotated: false, trimmed: false,
        spriteSourceSize: { x: 0, y: 0, w: size, h: size }, sourceSize: { w: size, h: size },
      }];
    }
    if (format === 'godot') return [name, { frame, duration, region: { x: frame.x, y: frame.y, width: size, height: size } }];
    return [name, { frame, duration }];
  })));
  if (format === 'godot') {
    return {
      frames, meta, texture: image,
      animations: names.map((frames, direction) => ({
        name: `${prefix}_dir${direction}`, speed: fps, loop: true, frames,
      })),
    };
  }
  return { frames, meta };
}

export function encodePng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new AppError('errorPng')),
    'image/png',
  ));
}

export async function encodeZip(atlas: SpriteAtlas, config: ExportParams, job: ExportJob = {}): Promise<Blob> {
  job.signal?.throwIfAborted();
  const { default: JSZip } = await import('jszip');
  job.signal?.throwIfAborted();
  const zip = new JSZip();
  const [color, normal] = await Promise.all([encodePng(atlas.color), atlas.normal && encodePng(atlas.normal)]);
  job.signal?.throwIfAborted();
  zip.file(`${atlas.baseName}_sheet.png`, color);
  if (normal) zip.file(`${atlas.baseName}_normal.png`, normal);
  if (config.includeJsonAtlas) {
    zip.file(`${atlas.baseName}.json`, JSON.stringify(createAtlasMetadata(atlas, config.atlasFormat), null, 2));
  }
  job.onProgress?.(0.7);
  // PNG already carries compressed image data.
  return zip.generateAsync({ type: 'blob', compression: 'STORE' }, ({ percent }) => {
    job.signal?.throwIfAborted();
    job.onProgress?.(0.7 + percent * 0.003);
  });
}

function gifPalette(pixels: Uint8ClampedArray, transparent: boolean, { applyPalette, quantize }: typeof import('gifenc')) {
  const maxColors = transparent ? 255 : 256;
  const opaque = new Uint8Array(pixels.length);
  const exact = new Map<number, number[]>();
  let end = 0;
  for (let offset = 0; offset < pixels.length; offset += 4) {
    if (pixels[offset + 3] === 0) {
      if (transparent) continue;
      pixels[offset] = 26;
      pixels[offset + 1] = 31;
      pixels[offset + 2] = 42;
      pixels[offset + 3] = 255;
    }
    const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
    opaque[end++] = r;
    opaque[end++] = g;
    opaque[end++] = b;
    opaque[end++] = 255;
    const rgb = (r << 16) | (g << 8) | b;
    if (exact.size <= maxColors && !exact.has(rgb)) exact.set(rgb, [r, g, b]);
  }

  if (!end) return { colors: [[0, 0, 0]], indexes: new Uint8Array(pixels.length / 4) };
  // gifenc reads the whole backing buffer, so exclude unused transparent samples with a copy.
  const colors = exact.size <= maxColors ? [...exact.values()] : quantize(opaque.slice(0, end), maxColors);
  const colorIndexes = new Map(colors.map(([r, g, b], index) => [(r << 16) | (g << 8) | b, index]));
  const quantized = exact.size > maxColors ? applyPalette(pixels, colors) : null;
  const indexes = new Uint8Array(pixels.length / 4);
  for (let pixel = 0; pixel < indexes.length; pixel++) {
    const offset = pixel * 4;
    if (pixels[offset + 3] === 0) continue;
    const rgb = (pixels[offset] << 16) | (pixels[offset + 1] << 8) | pixels[offset + 2];
    indexes[pixel] = (quantized?.[pixel] ?? colorIndexes.get(rgb) ?? 0) + Number(transparent);
  }
  if (transparent) colors.unshift([0, 0, 0]);
  return { colors, indexes };
}

function scaleIndexes(indexes: Uint8Array, size: number, scale: GifSettings['scale']) {
  if (scale === 1) return indexes;
  const width = size * scale;
  const scaled = new Uint8Array(width * width);
  for (let y = 0; y < size; y++) {
    const start = y * scale * width;
    for (let x = 0; x < size; x++) {
      scaled.fill(indexes[y * size + x], start + x * scale, start + (x + 1) * scale);
    }
    for (let repeat = 1; repeat < scale; repeat++) {
      scaled.copyWithin(start + repeat * width, start, start + width);
    }
  }
  return scaled;
}

export async function encodeGif(atlas: SpriteAtlas, settings: GifSettings, job: ExportJob = {}): Promise<Blob> {
  const { direction, scale, background } = settings;
  const { framesPerDirection, size, fps } = atlas;
  if (atlas.angles[direction] === undefined) throw new AppError('errorGifDirection');
  const context = atlas.color.getContext('2d');
  if (!context) throw new AppError('errorGifSource');
  const encoder = await import('gifenc');
  job.signal?.throwIfAborted();
  const gif = encoder.GIFEncoder();
  const transparent = background === 'transparent';
  const report = reportProgress(framesPerDirection, job);
  await report(0);
  for (let frame = 0; frame < framesPerDirection; frame++) {
    const { data } = context.getImageData(frame * size, direction * size, size, size);
    const { indexes, colors } = gifPalette(data, transparent, encoder);
    const delay = 10 * (Math.round((frame + 1) * 100 / fps) - Math.round(frame * 100 / fps));
    gif.writeFrame(scaleIndexes(indexes, size, scale), size * scale, size * scale, {
      palette: colors, delay, repeat: 0, transparent, transparentIndex: 0, dispose: transparent ? 2 : 1,
    });
    await report(frame + 1);
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}

export async function prepareDownload(
  kind: ExportKind,
  atlas: SpriteAtlas,
  config: ExportParams,
  gif: GifSettings,
  job: ExportJob,
): Promise<{ blob: Blob; name: string } | null> {
  const actual = {
    ...config,
    directions: atlas.angles.length as ExportParams['directions'],
    includeNormalMap: Boolean(atlas.normal),
  };
  const locked = requiresPro(kind, actual);
  if (locked && !hasStoredProLicense()) return null;
  const [blob, name] = kind === 'zip'
    ? [await encodeZip(atlas, actual, job), `${atlas.baseName}.zip`]
    : kind === 'png'
      ? [await encodePng(atlas.color), `${atlas.baseName}_sheet.png`]
      : [await encodeGif(atlas, gif, job), `${atlas.baseName}_dir${gif.direction}.gif`];
  job.signal?.throwIfAborted();
  return locked && !hasStoredProLicense() ? null : { blob, name };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
