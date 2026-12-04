import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Film, Image, RefreshCw, X } from 'lucide-react';
import { createSpriteAtlas, downloadBlob, encodeGif, encodePng, encodeZip } from '../core/SpriteExporter';
import type { AtlasRequest, GifSettings, SpriteAtlas } from '../core/SpriteExporter';
import { useEditorStore } from '../store/useEditorStore';
import type { ExportParams } from '../store/useEditorStore';
import type { IPixelEngine } from '../types/engine';

const STATIC_CLIP = { name: 'Static', duration: 0 };
const FPS = [6, 8, 12, 16, 24] as const;
const DIRECTIONS = [1, 4, 8] as const;
const GIF_SCALES = [1, 2, 4] as const;
type DownloadKind = 'zip' | 'png' | 'gif';

interface ExportModalProps {
  engine: Pick<IPixelEngine, 'captureFrame'>;
  onClose: () => void;
}

export function ExportModal({ engine, onClose }: ExportModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const downloadJob = useRef<AbortController | null>(null);
  const modelName = useEditorStore((state) => state.modelName);
  const clips = useEditorStore((state) => state.clips);
  const clipIndex = useEditorStore((state) => state.activeClipIndex);
  const camera = useEditorStore((state) => state.camera);
  const shader = useEditorStore((state) => state.shader);
  const lighting = useEditorStore((state) => state.lighting);
  const config = useEditorStore((state) => state.exportConfig);
  const update = useEditorStore((state) => state.updateExportConfig);
  const { fps, directions, includeNormalMap } = config;
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ request: AtlasRequest; revision: number; atlas: SpriteAtlas } | null>(null);
  const [view, setView] = useState<'color' | 'normal'>('color');
  const [gif, setGif] = useState<GifSettings>({ direction: 0, scale: 4, background: 'dark' });
  const [progress, setProgress] = useState(0);
  const [downloading, setDownloading] = useState<DownloadKind | null>(null);
  const [error, setError] = useState('');
  const request = useMemo<AtlasRequest>(() => ({
    modelName, clip: clips[clipIndex] ?? STATIC_CLIP, clipIndex,
    resolution: shader.resolution, yawDeg: camera.yawDeg, fps, directions, includeNormalMap,
  }), [modelName, clips, clipIndex, shader, camera, lighting, fps, directions, includeNormalMap]);
  const atlas = result?.request === request && result.revision === revision ? result.atlas : null;
  const gifDirection = Math.min(gif.direction, directions - 1);

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => {
      node?.close();
      downloadJob.current?.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setProgress(0);
    setResult(null);
    void createSpriteAtlas(engine, request, { signal: controller.signal, onProgress: setProgress })
      .then((atlas) => {
        if (!controller.signal.aborted) setResult({ request, revision, atlas });
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : '生成图集失败。');
      });
    return () => controller.abort();
  }, [engine, request, revision]);

  const shown = view === 'normal' ? atlas?.normal ?? atlas?.color : atlas?.color;
  useEffect(() => {
    const host = preview.current;
    if (!host || !shown) return;
    host.append(shown);
    return () => shown.remove();
  }, [shown]);

  async function download(kind: DownloadKind) {
    if (!atlas || downloadJob.current) return;
    const controller = new AbortController();
    downloadJob.current = controller;
    const job = { signal: controller.signal, onProgress: setProgress };
    setDownloading(kind);
    setError('');
    setProgress(0);
    try {
      const [blob, name] = kind === 'zip'
        ? [await encodeZip(atlas, config, job), `${atlas.baseName}.zip`]
        : kind === 'png'
          ? [await encodePng(atlas.color), `${atlas.baseName}_sheet.png`]
          : [await encodeGif(atlas, { ...gif, direction: gifDirection }, job), `${atlas.baseName}_dir${gifDirection}.gif`];
      controller.signal.throwIfAborted();
      downloadBlob(blob, name);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : '下载失败。');
    } finally {
      if (!controller.signal.aborted) setDownloading(null);
      downloadJob.current = null;
    }
  }

  const busy = Boolean(downloading || (!atlas && !error));
  const status = downloading === 'zip' ? '打包开发包'
    : downloading === 'gif' ? '编码 GIF' : downloading === 'png' ? '编码 PNG' : '生成图集';

  return (
    <dialog
      ref={dialog}
      className="export-dialog"
      aria-labelledby="export-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <header className="export-header">
        <div>
          <h2 id="export-title">导出精灵图</h2>
          <p>{modelName} <span>·</span> {request.clip.name}</p>
        </div>
        <button type="button" className="export-close" aria-label="关闭导出" onClick={onClose}><X size={19} /></button>
      </header>

      <div className="export-body">
        <div className="export-settings">
          <fieldset disabled={Boolean(downloading)}>
            <legend>图集设置</legend>
            <label className="setting-row">FPS
              <select aria-label="FPS" value={fps} onChange={(e) => update({ fps: Number(e.currentTarget.value) as ExportParams['fps'] })}>
                {FPS.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label className="setting-row">方向数
              <select aria-label="方向数" value={directions} onChange={(e) => {
                setGif((settings) => ({ ...settings, direction: 0 }));
                update({ directions: Number(e.currentTarget.value) as ExportParams['directions'] });
              }}>
                {DIRECTIONS.map((value) => <option key={value} value={value}>{value} 方向</option>)}
              </select>
            </label>
            <label className="setting-row">包含法线贴图
              <input type="checkbox" checked={includeNormalMap} onChange={(e) => {
                if (!e.currentTarget.checked) setView('color');
                update({ includeNormalMap: e.currentTarget.checked });
              }} />
            </label>
            <label className="setting-row">包含 JSON
              <input type="checkbox" checked={config.includeJsonAtlas} onChange={(e) => update({ includeJsonAtlas: e.currentTarget.checked })} />
            </label>
            <label className="setting-row">JSON 格式
              <select aria-label="JSON 格式" disabled={!config.includeJsonAtlas} value={config.atlasFormat}
                onChange={(e) => update({ atlasFormat: e.currentTarget.value as ExportParams['atlasFormat'] })}>
                <option value="generic">Generic</option>
                <option value="phaser">Phaser</option>
                <option value="godot">Godot</option>
              </select>
            </label>
          </fieldset>

          <fieldset disabled={Boolean(downloading)}>
            <legend>演示 GIF</legend>
            <label className="setting-row">GIF 方向
              <select aria-label="GIF 方向" value={gifDirection} onChange={(e) => setGif({ ...gif, direction: Number(e.currentTarget.value) })}>
                {Array.from({ length: directions }, (_, index) => (
                  <option key={index} value={index}>第 {index + 1} 行</option>
                ))}
              </select>
            </label>
            <label className="setting-row">GIF 放大倍率
              <select aria-label="GIF 放大倍率" value={gif.scale}
                onChange={(e) => setGif({ ...gif, scale: Number(e.currentTarget.value) as GifSettings['scale'] })}>
                {GIF_SCALES.map((value) => <option key={value} value={value}>{value}×</option>)}
              </select>
            </label>
            <label className="setting-row">GIF 背景
              <select aria-label="GIF 背景" value={gif.background}
                onChange={(e) => setGif({ ...gif, background: e.currentTarget.value as GifSettings['background'] })}>
                <option value="transparent">透明背景</option>
                <option value="dark">深色实底</option>
              </select>
            </label>
          </fieldset>
        </div>

        <section className="atlas-section" aria-label="图集预览">
          <div className="atlas-toolbar">
            <div className="atlas-tabs">
              <button type="button" className="preset-button" aria-pressed={view === 'color'} onClick={() => setView('color')}>彩色图集</button>
              <button type="button" className="preset-button" disabled={!atlas?.normal}
                aria-pressed={view === 'normal'} onClick={() => setView('normal')}>法线图集</button>
            </div>
            <button type="button" className="preset-button regenerate" disabled={Boolean(downloading)} onClick={() => setRevision(revision + 1)}>
              <RefreshCw size={13} /> 重新生成
            </button>
          </div>
          <div className="atlas-preview" ref={preview} />
          <p className="atlas-details">
            {atlas && <>{atlas.color.width} × {atlas.color.height} px · {atlas.framesPerDirection * atlas.angles.length} 帧
              （每方向 {atlas.framesPerDirection} 帧 × {atlas.angles.length} 方向）</>}
          </p>
        </section>
      </div>

      {busy && <div className="export-progress" role="status">
        <span>{status} {Math.round(progress * 100)}%</span>
        <progress value={progress} max={1} aria-label={status} />
      </div>}
      {error && <p className="export-error" role="alert">{error}</p>}
      <footer className="export-actions">
        <button type="button" className="export-trigger" disabled={!atlas || busy} onClick={() => void download('zip')}>
          <Download size={15} /> 下载开发包 (.zip)
        </button>
        <button type="button" className="preset-button" disabled={!atlas || busy} onClick={() => void download('png')}>
          <Image size={15} /> 仅下载图集 (.png)
        </button>
        <button type="button" className="preset-button" disabled={!atlas || busy} onClick={() => void download('gif')}>
          <Film size={15} /> 导出演示动图 (.gif)
        </button>
      </footer>
    </dialog>
  );
}
