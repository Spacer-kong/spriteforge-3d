import type {
  AnimationClipMeta,
  CameraRigParams,
  DebugChannel,
  EditorState,
  LightingParams,
  PixelShaderParams,
} from '../store/useEditorStore';

export interface CapturedFrame {
  width: number;
  height: number;
  /** Top-to-bottom RGBA pixel data, ready for Canvas ImageData. */
  rgba: Uint8ClampedArray;
}

export interface PixelEngineOptions {
  container: HTMLElement;
  initialState: Pick<EditorState, 'camera' | 'shader' | 'lighting' | 'debugChannel'>;
  onTimeUpdate?: (time: number) => void;
}

export interface IPixelEngine {
  loadProceduralDemo(): AnimationClipMeta[];
  loadModelFromFile(file: File): Promise<{ name: string; clips: AnimationClipMeta[] }>;

  setActiveClip(index: number): void;
  setPlaying(playing: boolean): void;
  setPlaybackSpeed(speed: number): void;
  seekTime(seconds: number): void;

  syncCamera(params: CameraRigParams): void;
  syncShader(params: PixelShaderParams): void;
  syncLighting(params: LightingParams): void;
  setDebugChannel(channel: DebugChannel): void;

  resize(width: number, height: number): void;
  captureFrame(options: {
    clipIndex: number;
    timeSeconds: number;
    yawDeg: number;
    mode: 'pixelated' | 'normal';
  }): CapturedFrame;
  dispose(): void;
}
