import { Camera, Grid2X2, Layers, Palette, Sun, WandSparkles } from 'lucide-react';
import { PALETTES } from '../core/palettes';
import { useEditorStore } from '../store/useEditorStore';
import type { PixelResolution, PixelShaderParams } from '../store/useEditorStore';
import { STYLE_PRESETS } from '../core/stylePresets';
import { useTranslations } from '../i18n/translations';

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

const BACKGROUNDS = ['checker', 'dark', 'green'] as const;
const STYLE_DETAILS = {
  classicRpg: 'classicDetails', gameBoy: 'gameBoyDetails', hdPixel: 'hdDetails', cleanRaw: 'cleanDetails',
} as const;

const RESOLUTIONS = [32, 48, 64, 96, 128, 256] as const satisfies readonly PixelResolution[];

export function RightPanel() {
  const t = useTranslations();
  const camera = useEditorStore((state) => state.camera);
  const lighting = useEditorStore((state) => state.lighting);
  const bgMode = useEditorStore((state) => state.bgMode);
  const shader = useEditorStore((state) => state.shader);
  const updateCamera = useEditorStore((state) => state.updateCamera);
  const updateLighting = useEditorStore((state) => state.updateLighting);
  const updateShader = useEditorStore((state) => state.updateShader);

  return (
    <aside className="editor-panel right-panel overflow-y-auto" aria-label={t.previewSettings}>
      <h2 className="panel-title">{t.previewSettings}</h2>

      <section className="panel-section">
        <h3 className="section-title"><WandSparkles size={15} /> {t.stylePresets}</h3>
        <div className="style-presets">
          {(Object.keys(STYLE_PRESETS) as (keyof typeof STYLE_PRESETS)[]).map((id) => {
            const preset = STYLE_PRESETS[id];
            const selected = Object.entries(preset).every(([key, value]) => shader[key as keyof PixelShaderParams] === value);
            return (
              <button type="button" className="preset-button style-card" key={id}
                aria-label={t[id]} aria-pressed={selected} title={`${t[id]} · ${t[STYLE_DETAILS[id]]}`}
                onClick={() => updateShader(preset)}>
                <strong>{t[id]}</strong>
                <small>{t[STYLE_DETAILS[id]]}</small>
              </button>
            );
          })}
        </div>
      </section>

      <section className="panel-section">
        <h3 className="section-title"><Camera size={15} /> {t.camera}</h3>
        <SliderField label={t.yaw} min={0} max={360} value={camera.yawDeg} unit="°"
          onChange={(yawDeg) => updateCamera({ yawDeg })} />
        <SliderField label={t.pitch} min={0} max={85} step="any" value={camera.pitchDeg} unit="°"
          onChange={(pitchDeg) => updateCamera({ pitchDeg })} />
        <SliderField label={t.zoom} min={0.5} max={2.5} step="any" value={camera.zoom} unit="×"
          onChange={(zoom) => updateCamera({ zoom })} />
        <SliderField label={t.verticalOffset} min={-1} max={1} step={0.01} value={camera.offsetY}
          onChange={(offsetY) => updateCamera({ offsetY })} />
      </section>

      <section className="panel-section">
        <h3 className="section-title"><Sun size={15} /> {t.lighting}</h3>
        <SliderField label={t.keyAzimuth} min={0} max={360} value={lighting.keyAzimuthDeg} unit="°"
          onChange={(keyAzimuthDeg) => updateLighting({ keyAzimuthDeg })} />
        <SliderField label={t.keyElevation} min={10} max={85} value={lighting.keyElevationDeg} unit="°"
          onChange={(keyElevationDeg) => updateLighting({ keyElevationDeg })} />
        <SliderField label={t.keyIntensity} min={0.5} max={3} step={0.05} value={lighting.keyIntensity}
          onChange={(keyIntensity) => updateLighting({ keyIntensity })} />
        <SliderField label={t.ambientIntensity} min={0.1} max={1.5} step={0.05} value={lighting.ambientIntensity}
          onChange={(ambientIntensity) => updateLighting({ ambientIntensity })} />
      </section>

      <section className="panel-section">
        <h3 className="section-title"><Layers size={15} /> {t.background}</h3>
        <div className="background-buttons">
          {BACKGROUNDS.map((mode) => (
            <button
              type="button"
              key={mode}
              className="preset-button"
              aria-pressed={bgMode === mode}
              onClick={() => useEditorStore.setState({ bgMode: mode })}
            >
              {t[mode]}
            </button>
          ))}
        </div>
      </section>

      <section className="panel-section">
        <h3 className="section-title"><Grid2X2 size={15} /> {t.pixel}</h3>
        <label className="setting-row">
          {t.resolution}
          <select
            aria-label={t.resolution}
            value={shader.resolution}
            onChange={(event) => updateShader({ resolution: Number(event.currentTarget.value) as PixelResolution })}
          >
            {RESOLUTIONS.map((size) => <option value={size} key={size}>{size} × {size}</option>)}
          </select>
        </label>
        <label className="setting-row">
          {t.palette}
          <select aria-label={t.palette} value={shader.paletteId} onChange={(event) => updateShader({ paletteId: event.currentTarget.value })}>
            {Object.entries(PALETTES).map(([id, { label }]) => <option value={id} key={id}>{id === 'none' ? t.noPalette : label}</option>)}
          </select>
        </label>
        <SliderField label={t.colorSteps} min={2} max={16} value={shader.colorSteps}
          onChange={(colorSteps) => updateShader({ colorSteps })} />
        <SliderField label={t.dither} min={0} max={1} step={0.01} value={shader.ditherStrength}
          onChange={(ditherStrength) => updateShader({ ditherStrength })} />
      </section>

      <section className="panel-section">
        <h3 className="section-title"><Palette size={15} /> {t.shader}</h3>
        <label className="setting-row">
          {t.outerOutline}
          <input aria-label={t.outerOutline} type="checkbox" checked={shader.outlineEnabled}
            onChange={(event) => updateShader({ outlineEnabled: event.currentTarget.checked })} />
        </label>
        <label className="setting-row">
          {t.outlineColor}
          <input aria-label={t.outlineColor} type="color" value={shader.outlineColor}
            onChange={(event) => updateShader({ outlineColor: event.currentTarget.value })} />
        </label>
        <label className="setting-row">
          {t.outlineThickness}
          <select
            aria-label={t.outlineThickness}
            value={shader.outlineThickness}
            onChange={(event) => updateShader({ outlineThickness: event.currentTarget.value === '2' ? 2 : 1 })}
          >
            <option value={1}>1 px</option>
            <option value={2}>2 px</option>
          </select>
        </label>
        <SliderField label={t.crease} min={0} max={1} step={0.01} value={shader.innerEdgeStrength}
          onChange={(innerEdgeStrength) => updateShader({ innerEdgeStrength })} />
        <SliderField label={t.alpha} min={0.1} max={0.9} step={0.01} value={shader.alphaThreshold}
          onChange={(alphaThreshold) => updateShader({ alphaThreshold })} />
      </section>
    </aside>
  );
}
