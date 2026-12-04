import type { PixelShaderParams } from '../store/useEditorStore';

const base = {
  outlineEnabled: true,
  outlineColor: '#111116',
  outlineThickness: 1,
  innerEdgeStrength: 0,
  ditherStrength: 0,
  colorSteps: 8,
  paletteId: 'none',
  alphaThreshold: 0.5,
} as const;

export const STYLE_PRESETS = {
  classicRpg: { ...base, resolution: 64, paletteId: 'pico8', ditherStrength: 0.2 },
  gameBoy: { ...base, resolution: 48, paletteId: 'gameboy', outlineColor: '#0f380f', ditherStrength: 0.5 },
  hdPixel: { ...base, resolution: 128, colorSteps: 12, innerEdgeStrength: 0.55 },
  cleanRaw: { ...base, resolution: 64, outlineEnabled: false, colorSteps: 16 },
} satisfies Record<string, PixelShaderParams>;
