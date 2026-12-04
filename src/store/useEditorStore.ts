import { create } from 'zustand';
import { hasStoredProLicense } from '../core/license';
import type { Language } from '../i18n/translations';

export type CameraPreset = 'side' | 'isometric' | 'topdown' | 'front';
export type ExportDirections = 1 | 4 | 8;
export type DebugChannel = 'final' | 'raw' | 'outline' | 'normal' | 'quad';
export type PixelResolution = 32 | 48 | 64 | 96 | 128 | 256;

export interface AnimationClipMeta {
  name: string;
  duration: number;
}

export interface PixelShaderParams {
  resolution: PixelResolution;
  outlineEnabled: boolean;
  outlineColor: string;
  outlineThickness: 1 | 2;
  innerEdgeStrength: number;
  ditherStrength: number;
  colorSteps: number;
  paletteId: string;
  alphaThreshold: number;
}

export interface CameraRigParams {
  preset: CameraPreset;
  yawDeg: number;
  pitchDeg: number;
  zoom: number;
  offsetY: number;
}

export interface LightingParams {
  keyAzimuthDeg: number;
  keyElevationDeg: number;
  keyIntensity: number;
  ambientIntensity: number;
}

export interface ExportParams {
  fps: 6 | 8 | 12 | 16 | 24;
  directions: ExportDirections;
  includeNormalMap: boolean;
  includeJsonAtlas: boolean;
  atlasFormat: 'generic' | 'phaser' | 'godot';
}

export interface EditorState {
  modelName: string;
  isDemo: boolean;
  clips: AnimationClipMeta[];
  activeClipIndex: number;
  isPlaying: boolean;
  playbackSpeed: number;
  currentTime: number;

  camera: CameraRigParams;
  shader: PixelShaderParams;
  lighting: LightingParams;
  exportConfig: ExportParams;

  bgMode: 'checker' | 'dark' | 'green';
  debugChannel: DebugChannel;
  isProUnlocked: boolean;
  language: Language;

  setModelMeta: (name: string, clips: AnimationClipMeta[], isDemo?: boolean) => void;
  setLanguage: (language: Language) => void;
  setActiveClip: (index: number) => void;
  setPlaying: (playing: boolean) => void;
  setCurrentTime: (time: number) => void;
  updateCamera: (patch: Partial<CameraRigParams>) => void;
  applyCameraPreset: (preset: CameraPreset) => void;
  updateShader: (patch: Partial<PixelShaderParams>) => void;
  updateLighting: (patch: Partial<LightingParams>) => void;
  updateExportConfig: (patch: Partial<ExportParams>) => void;
  toggleDebugQuad: () => void;
  resetAll: () => void;
}

export const CAMERA_PRESETS: Record<CameraPreset, Pick<CameraRigParams, 'yawDeg' | 'pitchDeg'>> = {
  side: { yawDeg: 90, pitchDeg: 0 },
  front: { yawDeg: 0, pitchDeg: 0 },
  isometric: { yawDeg: 45, pitchDeg: 35.264 },
  topdown: { yawDeg: 0, pitchDeg: 65 },
};

const defaults = {
  isPlaying: true,
  playbackSpeed: 1,
  currentTime: 0,
  camera: { preset: 'isometric', ...CAMERA_PRESETS.isometric, zoom: 1, offsetY: 0 },
  shader: {
    resolution: 64,
    outlineEnabled: true,
    outlineColor: '#111116',
    outlineThickness: 1,
    innerEdgeStrength: 0,
    ditherStrength: 0,
    colorSteps: 8,
    paletteId: 'none',
    alphaThreshold: 0.5,
  },
  lighting: { keyAzimuthDeg: 28, keyElevationDeg: 48, keyIntensity: 2.1, ambientIntensity: 0.85 },
  exportConfig: { fps: 12, directions: 1, includeNormalMap: false, includeJsonAtlas: true, atlasFormat: 'generic' },
  bgMode: 'checker',
  debugChannel: 'final',
} satisfies Pick<EditorState,
  'isPlaying' | 'playbackSpeed' | 'currentTime' | 'camera' | 'shader' |
  'lighting' | 'exportConfig' | 'bgMode' | 'debugChannel'
>;

const LANGUAGE_KEY = 'spriteforge.language';

function readLanguage(): Language {
  try {
    return localStorage.getItem(LANGUAGE_KEY) === 'zh' ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}

export const useEditorStore = create<EditorState>()((set) => ({
  ...defaults,
  language: readLanguage(),
  isProUnlocked: hasStoredProLicense(),
  modelName: '',
  isDemo: false,
  clips: [],
  activeClipIndex: -1,

  setModelMeta: (modelName, clips, isDemo = false) => set({
    modelName,
    isDemo,
    clips,
    activeClipIndex: clips.length ? 0 : -1,
    isPlaying: clips.length > 0,
    currentTime: 0,
  }),
  setLanguage: (language) => {
    try {
      localStorage.setItem(LANGUAGE_KEY, language);
    } catch {
      // The current tab can still switch languages when storage is unavailable.
    }
    set({ language });
  },
  setActiveClip: (index) => set((state) =>
    state.clips[index] && index !== state.activeClipIndex
      ? { activeClipIndex: index, currentTime: 0 }
      : state,
  ),
  setPlaying: (playing) => set((state) => ({ isPlaying: playing && state.activeClipIndex >= 0 })),
  setCurrentTime: (time) => set((state) => ({
    currentTime: Math.min(Math.max(time, 0), state.clips[state.activeClipIndex]?.duration ?? 0),
  })),
  updateCamera: (patch) => set((state) => ({ camera: { ...state.camera, ...patch } })),
  applyCameraPreset: (preset) => set((state) => ({
    camera: { ...state.camera, preset, ...CAMERA_PRESETS[preset] },
  })),
  updateShader: (patch) => set((state) => ({ shader: { ...state.shader, ...patch } })),
  updateLighting: (patch) => set((state) => ({ lighting: { ...state.lighting, ...patch } })),
  updateExportConfig: (patch) => set((state) => ({ exportConfig: { ...state.exportConfig, ...patch } })),
  toggleDebugQuad: () => set((state) => ({ debugChannel: state.debugChannel === 'quad' ? 'final' : 'quad' })),
  resetAll: () => set((state) => ({ ...defaults, isPlaying: state.activeClipIndex >= 0 })),
}));
