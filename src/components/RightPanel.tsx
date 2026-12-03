import { Camera, Grid2X2, Layers, Palette, Sun } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';
import type { EditorState } from '../store/useEditorStore';

interface SliderFieldProps {
  label: string;
  min: number;
  max: number;
  step?: number | 'any';
  value: number;
  unit?: string;
  onChange: (value: number) => void;
}

function SliderField({ label, min, max, step = 1, value, unit = '', onChange }: SliderFieldProps) {
  return (
    <label className="slider-field">
      <span className="slider-label">
        <span>{label}</span>
        <output>{Number(value.toFixed(3))}{unit}</output>
      </span>
      <input
        type="range"
        className="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
    </label>
  );
}

const BACKGROUNDS: Record<EditorState['bgMode'], string> = {
  checker: '棋盘',
  dark: '深色',
  green: '绿幕',
};

export function RightPanel() {
  const camera = useEditorStore((state) => state.camera);
  const lighting = useEditorStore((state) => state.lighting);
  const bgMode = useEditorStore((state) => state.bgMode);
  const shader = useEditorStore((state) => state.shader);
  const updateCamera = useEditorStore((state) => state.updateCamera);
  const updateLighting = useEditorStore((state) => state.updateLighting);

  return (
    <aside className="editor-panel right-panel" aria-label="预览参数">
      <h2 className="panel-title">预览参数</h2>

      <section className="panel-section">
        <h3 className="section-title"><Camera size={15} /> 相机</h3>
        <SliderField label="水平角" min={0} max={360} value={camera.yawDeg} unit="°"
          onChange={(yawDeg) => updateCamera({ yawDeg })} />
        <SliderField label="俯角" min={0} max={85} step="any" value={camera.pitchDeg} unit="°"
          onChange={(pitchDeg) => updateCamera({ pitchDeg })} />
        <SliderField label="缩放" min={0.5} max={2.5} step="any" value={camera.zoom} unit="×"
          onChange={(zoom) => updateCamera({ zoom })} />
        <SliderField label="垂直偏移" min={-1} max={1} step={0.01} value={camera.offsetY}
          onChange={(offsetY) => updateCamera({ offsetY })} />
      </section>

      <section className="panel-section">
        <h3 className="section-title"><Sun size={15} /> 灯光</h3>
        <SliderField label="主光方位" min={0} max={360} value={lighting.keyAzimuthDeg} unit="°"
          onChange={(keyAzimuthDeg) => updateLighting({ keyAzimuthDeg })} />
        <SliderField label="主光仰角" min={10} max={85} value={lighting.keyElevationDeg} unit="°"
          onChange={(keyElevationDeg) => updateLighting({ keyElevationDeg })} />
        <SliderField label="主光强度" min={0.5} max={3} step={0.05} value={lighting.keyIntensity}
          onChange={(keyIntensity) => updateLighting({ keyIntensity })} />
        <SliderField label="环境光强度" min={0.1} max={1.5} step={0.05} value={lighting.ambientIntensity}
          onChange={(ambientIntensity) => updateLighting({ ambientIntensity })} />
      </section>

      <section className="panel-section">
        <h3 className="section-title"><Layers size={15} /> 背景</h3>
        <div className="background-buttons">
          {(Object.keys(BACKGROUNDS) as EditorState['bgMode'][]).map((mode) => (
            <button
              type="button"
              key={mode}
              className="preset-button"
              aria-pressed={bgMode === mode}
              onClick={() => useEditorStore.setState({ bgMode: mode })}
            >
              {BACKGROUNDS[mode]}
            </button>
          ))}
        </div>
      </section>

      <fieldset className="panel-section pending-section" disabled>
        <h3 className="section-title"><Grid2X2 size={15} /> 像素 <span>Day 2 接入</span></h3>
        <label className="disabled-field">
          输出分辨率
          <select aria-label="输出分辨率"><option>{shader.resolution} × {shader.resolution}</option></select>
        </label>
      </fieldset>

      <fieldset className="panel-section pending-section" disabled>
        <h3 className="section-title"><Palette size={15} /> Shader <span>Day 2 接入</span></h3>
        <label className="disabled-field">
          外轮廓
          <input aria-label="外轮廓" type="checkbox" checked={shader.outlineEnabled} readOnly />
        </label>
      </fieldset>
    </aside>
  );
}
