import { Box, Camera, Clapperboard, Shield, Upload } from 'lucide-react';
import { clipLabel, useTranslations } from '../i18n/translations';
import { useEditorStore } from '../store/useEditorStore';
const CAMERA_PRESET_ORDER = ['front', 'side', 'isometric', 'topdown'] as const;

interface LeftPanelProps {
  onImport: () => void;
  onLoadDemo: () => void;
}

export function LeftPanel({ onImport, onLoadDemo }: LeftPanelProps) {
  const t = useTranslations();
  const isDemo = useEditorStore((state) => state.isDemo);
  const modelName = useEditorStore((state) => state.isDemo ? t.demoName : state.modelName);
  const clips = useEditorStore((state) => state.clips);
  const activeClipIndex = useEditorStore((state) => state.activeClipIndex);
  const setActiveClip = useEditorStore((state) => state.setActiveClip);
  const preset = useEditorStore((state) => state.camera.preset);
  const applyCameraPreset = useEditorStore((state) => state.applyCameraPreset);

  return (
    <aside className="editor-panel left-panel overflow-y-auto" aria-label={t.assets}>
      <h2 className="panel-title">{t.assets}</h2>

      <section className="panel-section">
        <h3 className="section-title"><Box size={15} /> {t.model}</h3>
        {modelName && <p className="model-name" title={modelName}>{modelName}</p>}
        <button type="button" className="import-button" onClick={onImport}>
          <Upload size={15} /> {t.importModel}
        </button>
        <button type="button" className="demo-button" onClick={onLoadDemo}>
          <Shield size={15} /> {t.loadDemo}
        </button>
      </section>

      <section className="panel-section">
        <h3 className="section-title"><Clapperboard size={15} /> {t.animationClips}</h3>
        {clips.length > 0 ? (
          <div className="clip-list">
            {clips.map((clip, index) => (
              <button
                type="button"
                key={index}
                className="clip-button"
                aria-pressed={index === activeClipIndex}
                onClick={() => setActiveClip(index)}
              >
                <span>{clipLabel(t, clip.name, isDemo)}</span>
                <span className="clip-duration">{clip.duration.toFixed(2)} s</span>
              </button>
            ))}
          </div>
        ) : modelName && <p className="muted">{t.noAnimation}</p>}
      </section>

      <section className="panel-section">
        <h3 className="section-title"><Camera size={15} /> {t.cameraPresets}</h3>
        <div className="preset-grid">
          {CAMERA_PRESET_ORDER.map((key) => (
            <button
              type="button"
              key={key}
              className="preset-button"
              aria-pressed={preset === key}
              onClick={() => applyCameraPreset(key)}
            >
              {t[key]}
            </button>
          ))}
        </div>
      </section>
    </aside>
  );
}
