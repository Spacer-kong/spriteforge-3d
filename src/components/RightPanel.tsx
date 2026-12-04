import { Camera, Grid2X2, Layers, Palette, Sun } from 'lucide-react';
import { PALETTES } from '../core/palettes';
import { useEditorStore } from '../store/useEditorStore';
import type { EditorState, PixelResolution } from '../store/useEditorStore';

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

const RESOLUTIONS = [32, 48, 64, 96, 128, 256] as const satisfies readonly PixelResolution[];

export function RightPanel() {
  const camera = useEditorStore((state) => state.camera);
  const lighting = useEditorStore((state) => state.lighting);
  const bgMode = useEditorStore((state) => state.bgMode);
  const shader = useEditorStore((state) => state.shader);
  const updateCamera = useEditorStore((state) => state.updateCamera);
  const updateLighting = useEditorStore((state) => state.updateLighting);
  const updateShader = useEditorStore((state) => state.updateShader);

  return (
    <aside className="editor-panel right-panel overflow-y-auto" aria-label="预览参数">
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

      <section className="panel-section">
        <h3 className="section-title"><Grid2X2 size={15} /> 像素</h3>
        <label className="setting-row">
          输出分辨率
          <select
            aria-label="输出分辨率"
            value={shader.resolution}
            onChange={(event) => updateShader({ resolution: Number(event.currentTarget.value) as PixelResolution })}
          >
            {RESOLUTIONS.map((size) => <option value={size} key={size}>{size} × {size}</option>)}
          </select>
        </label>
        <label className="setting-row">
          色板
          <select aria-label="色板" value={shader.paletteId} onChange={(event) => updateShader({ paletteId: event.currentTarget.value })}>
            {Object.entries(PALETTES).map(([id, { label }]) => <option value={id} key={id}>{label}</option>)}
          </select>
        </label>
        <SliderField label="色阶数" min={2} max={16} value={shader.colorSteps}
          onChange={(colorSteps) => updateShader({ colorSteps })} />
        <SliderField label="Bayer 抖动强度" min={0} max={1} step={0.01} value={shader.ditherStrength}
          onChange={(ditherStrength) => updateShader({ ditherStrength })} />
      </section>

      <section className="panel-section">
        <h3 className="section-title"><Palette size={15} /> Shader</h3>
        <label className="setting-row">
          外轮廓
          <input aria-label="外轮廓" type="checkbox" checked={shader.outlineEnabled}
            onChange={(event) => updateShader({ outlineEnabled: event.currentTarget.checked })} />
        </label>
        <label className="setting-row">
          描边颜色
          <input aria-label="描边颜色" type="color" value={shader.outlineColor}
            onChange={(event) => updateShader({ outlineColor: event.currentTarget.value })} />
        </label>
        <label className="setting-row">
          描边粗细
          <select
            aria-label="描边粗细"
            value={shader.outlineThickness}
            onChange={(event) => updateShader({ outlineThickness: event.currentTarget.value === '2' ? 2 : 1 })}
          >
            <option value={1}>1 px</option>
            <option value={2}>2 px</option>
          </select>
        </label>
        <SliderField label="内部结构线强度" min={0} max={1} step={0.01} value={shader.innerEdgeStrength}
          onChange={(innerEdgeStrength) => updateShader({ innerEdgeStrength })} />
        <SliderField label="Alpha 阈值" min={0.1} max={0.9} step={0.01} value={shader.alphaThreshold}
          onChange={(alphaThreshold) => updateShader({ alphaThreshold })} />
      </section>
    </aside>
  );
}
