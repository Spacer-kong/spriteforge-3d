import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Film, Image, LockKeyhole, RefreshCw, X } from 'lucide-react';
import { createSpriteAtlas, downloadBlob, prepareDownload } from '../core/SpriteExporter';
import { requiresPro } from '../core/license';
import type { ExportKind } from '../core/license';
import { errorText } from '../i18n/errors';
import { clipLabel, formatMessage, useTranslations } from '../i18n/translations';
import { ProModal } from './ProModal';
import type { AtlasRequest, GifSettings, SpriteAtlas } from '../core/SpriteExporter';
import { useEditorStore } from '../store/useEditorStore';
import type { ExportParams } from '../store/useEditorStore';
import type { IPixelEngine } from '../types/engine';

const STATIC_CLIP = { name: 'Static', duration: 0 };
const FPS = [6, 8, 12, 16, 24] as const;
const DIRECTIONS = [1, 4, 8] as const;
const GIF_SCALES = [1, 2, 4] as const;

interface ExportModalProps {
  engine: Pick<IPixelEngine, 'captureFrame'>;
  onClose: () => void;
}

export function ExportModal({ engine, onClose }: ExportModalProps) {
  const t = useTranslations();
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const downloadJob = useRef<AbortController | null>(null);
  const modelName = useEditorStore((state) => state.modelName);
  const isDemo = useEditorStore((state) => state.isDemo);
  const unlocked = useEditorStore((state) => state.isProUnlocked);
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
  const [downloading, setDownloading] = useState<ExportKind | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [proOpen, setProOpen] = useState(false);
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
    setError(null);
    setProgress(0);
    setResult(null);
    void createSpriteAtlas(engine, request, { signal: controller.signal, onProgress: setProgress })
      .then((atlas) => {
        if (!controller.signal.aborted) setResult({ request, revision, atlas });
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(failure);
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

  async function download(kind: ExportKind) {
    if (!atlas || downloadJob.current) return;
    if (!unlocked && requiresPro(kind, config)) {
      setProOpen(true);
      return;
    }
    const controller = new AbortController();
    downloadJob.current = controller;
    const job = { signal: controller.signal, onProgress: setProgress };
    setDownloading(kind);
    setError(null);
    setProgress(0);
    try {
      const file = await prepareDownload(kind, atlas, config, { ...gif, direction: gifDirection }, job);
      if (file) downloadBlob(file.blob, file.name);
      else {
        useEditorStore.setState({ isProUnlocked: false });
        setProOpen(true);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure);
    } finally {
      if (!controller.signal.aborted) setDownloading(null);
      downloadJob.current = null;
    }
  }

  const busy = Boolean(downloading || (!atlas && !error));
  const status = downloading === 'zip' ? t.packingZip
    : downloading === 'gif' ? t.encodingGif : downloading === 'png' ? t.encodingPng : t.generatingAtlas;
  const proPreview = !unlocked && requiresPro('zip', config);
  const badge = <span className="pro-badge">PRO</span>;

  function updateProOption(patch: Partial<ExportParams>, selectedPro: boolean) {
    update(patch);
    if (selectedPro && !unlocked) setProOpen(true);
  }

  return (
    <>
    <dialog
      ref={dialog}
      className="export-dialog"
      aria-labelledby="export-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <header className="export-header">
        <div>
          <h2 id="export-title">{t.exportSprites}</h2>
          <p>{isDemo ? t.demoName : modelName} <span>·</span> {clipIndex < 0 ? t.staticPose : clipLabel(t, request.clip.name, isDemo)}</p>
        </div>
        <div className="export-header-actions">
          {unlocked ? <span className="pro-badge">{t.proUnlocked}</span> : (
            <button type="button" className="preset-button unlock-pro" onClick={() => setProOpen(true)}>
              <LockKeyhole size={13} /> {t.unlockPro}
            </button>
          )}
          <button type="button" className="export-close" aria-label={t.closeExport} onClick={onClose}><X size={19} /></button>
        </div>
      </header>

      <div className="export-body">
        <div className="export-settings">
          <fieldset disabled={Boolean(downloading)}>
            <legend>{t.atlasSettings}</legend>
            <label className="setting-row">FPS
              <select aria-label="FPS" value={fps} onChange={(e) => update({ fps: Number(e.currentTarget.value) as ExportParams['fps'] })}>
                {FPS.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label className="setting-row">{t.directionCount}
              <select aria-label={t.directionCount} value={directions} onChange={(e) => {
                setGif((settings) => ({ ...settings, direction: 0 }));
                const count = Number(e.currentTarget.value) as ExportParams['directions'];
                updateProOption({ directions: count }, count > 1);
              }}>
                {DIRECTIONS.map((value) => (
                  <option key={value} value={value}>{value === 1 ? t.oneDirection : formatMessage(t.manyDirections, { count: value }) + ' · PRO'}</option>
                ))}
              </select>
            </label>
            <label className="setting-row"><span>{t.includeNormals} {badge}</span>
              <input type="checkbox" aria-label={t.includeNormals} checked={includeNormalMap} onChange={(e) => {
                const checked = e.currentTarget.checked;
                setView(checked ? 'normal' : 'color');
                updateProOption({ includeNormalMap: checked }, checked);
              }} />
            </label>
            <label className="setting-row">{t.includeJson}
              <input type="checkbox" checked={config.includeJsonAtlas} onChange={(e) => updateProOption({ includeJsonAtlas: e.currentTarget.checked }, e.currentTarget.checked && config.atlasFormat !== 'generic')} />
            </label>
            <label className="setting-row">{t.jsonFormat}
              <select aria-label={t.jsonFormat} disabled={!config.includeJsonAtlas} value={config.atlasFormat}
                onChange={(e) => {
                  const format = e.currentTarget.value as ExportParams['atlasFormat'];
                  updateProOption({ atlasFormat: format }, format !== 'generic');
                }}>
                <option value="generic">Generic</option>
                <option value="phaser">Phaser · PRO</option>
                <option value="godot">Godot · PRO</option>
              </select>
            </label>
          </fieldset>

          <fieldset disabled={Boolean(downloading)}>
            <legend>{t.demoGif}</legend>
            <label className="setting-row">{t.gifDirection}
              <select aria-label={t.gifDirection} value={gifDirection} onChange={(e) => setGif({ ...gif, direction: Number(e.currentTarget.value) })}>
                {Array.from({ length: directions }, (_, index) => (
                  <option key={index} value={index}>{formatMessage(t.gifRow, { count: index + 1 })}</option>
                ))}
              </select>
            </label>
            <label className="setting-row">{t.gifScale}
              <select aria-label={t.gifScale} value={gif.scale}
                onChange={(e) => setGif({ ...gif, scale: Number(e.currentTarget.value) as GifSettings['scale'] })}>
                {GIF_SCALES.map((value) => <option key={value} value={value}>{value}×</option>)}
              </select>
            </label>
            <label className="setting-row">{t.gifBackground}
              <select aria-label={t.gifBackground} value={gif.background}
                onChange={(e) => setGif({ ...gif, background: e.currentTarget.value as GifSettings['background'] })}>
                <option value="transparent">{t.transparent}</option>
                <option value="dark">{t.solidDark}</option>
              </select>
            </label>
          </fieldset>
        </div>

        <section className="atlas-section" aria-label={t.atlasPreview}>
          <div className="atlas-toolbar">
            <div className="atlas-tabs">
              <button type="button" className="preset-button" aria-pressed={view === 'color'} onClick={() => setView('color')}>{t.colorAtlas}</button>
              <button type="button" className="preset-button" disabled={!atlas?.normal}
                aria-pressed={view === 'normal'} onClick={() => setView('normal')}>{t.normalAtlas}</button>
            </div>
            <button type="button" className="preset-button regenerate" disabled={Boolean(downloading)} onClick={() => setRevision(revision + 1)}>
              <RefreshCw size={13} /> {t.regenerate}
            </button>
          </div>
          <div className="atlas-preview" ref={preview} />
          <p className="atlas-details">
            {atlas && formatMessage(t.atlasDetails, {
              width: atlas.color.width, height: atlas.color.height, total: atlas.framesPerDirection * atlas.angles.length,
              frames: atlas.framesPerDirection, directions: atlas.angles.length,
            })}
          </p>
        </section>
      </div>

      {busy && <div className="export-progress" role="status">
        <span>{status} {Math.round(progress * 100)}%</span>
        <progress value={progress} max={1} aria-label={status} />
      </div>}
      {Boolean(error) && <p className="export-error" role="alert">{errorText(t, error, atlas ? 'errorDownload' : 'errorAtlas')}</p>}
      {proPreview && <p className="pro-preview-note"><span className="pro-badge">{t.proPreview}</span> {t.proPreviewNote}</p>}
      <footer className="export-actions">
        <button type="button" className="export-trigger" disabled={!atlas || busy} onClick={() => void download('zip')}>
          <Download size={15} /> {t.downloadZip} {proPreview && badge}
        </button>
        <button type="button" className="preset-button" disabled={!atlas || busy} onClick={() => void download('png')}>
          <Image size={15} /> {t.downloadPng} {!unlocked && requiresPro('png', config) && badge}
        </button>
        <button type="button" className="preset-button" disabled={!atlas || busy} onClick={() => void download('gif')}>
          <Film size={15} /> {t.downloadGif}
        </button>
      </footer>
    </dialog>
    {proOpen && <ProModal onClose={() => setProOpen(false)} />}
    </>
  );
}
