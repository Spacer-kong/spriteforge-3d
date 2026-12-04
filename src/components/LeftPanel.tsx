import { Box, Camera, Clapperboard, Shield, Upload } from 'lucide-react';
import { DEMO_NAME } from '../core/ProceduralDemo';
import { useEditorStore } from '../store/useEditorStore';
import type { CameraPreset } from '../store/useEditorStore';

export const PRESET_LABELS: Record<CameraPreset, string> = {
  front: '正面',
  side: '侧面',
  isometric: '等距',
  topdown: '俯视',
};

interface LeftPanelProps {
  onImport: () => void;
  onLoadDemo: () => void;
}

export function LeftPanel({ onImport, onLoadDemo }: LeftPanelProps) {
  const modelName = useEditorStore((state) => state.modelName);
  const clips = useEditorStore((state) => state.clips);
  const activeClipIndex = useEditorStore((state) => state.activeClipIndex);
  const setActiveClip = useEditorStore((state) => state.setActiveClip);
  const preset = useEditorStore((state) => state.camera.preset);
  const applyCameraPreset = useEditorStore((state) => state.applyCameraPreset);

  return (
    <aside className="editor-panel left-panel overflow-y-auto" aria-label="素材与预设">
      <h2 className="panel-title">素材与预设</h2>

      <section className="panel-section">
        <h3 className="section-title"><Box size={15} /> 模型</h3>
        {modelName && <p className="model-name" title={modelName}>{modelName}</p>}
        <button type="button" className="import-button" onClick={onImport}>
          <Upload size={15} /> 导入模型
        </button>
        <button type="button" className="demo-button" onClick={onLoadDemo}>
          <Shield size={15} /> 加载内置{DEMO_NAME}
        </button>
      </section>

      <section className="panel-section">
        <h3 className="section-title"><Clapperboard size={15} /> 动画片段</h3>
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
                <span>{clip.name}</span>
                <span className="clip-duration">{clip.duration.toFixed(2)} s</span>
              </button>
            ))}
          </div>
        ) : <p className="muted">当前模型没有动画。</p>}
      </section>

      <section className="panel-section">
        <h3 className="section-title"><Camera size={15} /> 相机预设</h3>
        <div className="preset-grid">
          {(Object.keys(PRESET_LABELS) as CameraPreset[]).map((key) => (
            <button
              type="button"
              key={key}
              className="preset-button"
              aria-pressed={preset === key}
              onClick={() => applyCameraPreset(key)}
            >
              {PRESET_LABELS[key]}
            </button>
          ))}
        </div>
      </section>
    </aside>
  );
}
