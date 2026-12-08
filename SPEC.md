# SpriteForge 3D — Technical Specification (SPEC.md)

## 1. Project Overview
SpriteForge 3D is a pure client-side web application that converts animated 3D models (`.glb` / `.gltf`) into crisp, game-ready 2D pixel art sprite sheets, normal map sheets, and turntable GIFs in real time.

### Core Goals
- **Zero Backend:** All rendering, shader post-processing, and ZIP/GIF packaging run 100% in the browser via WebGL2 + Canvas 2D.
- **WYSIWYG Consistency:** The exported sprite frames MUST be pixel-for-pixel identical to the real-time viewport preview.
- **Instant Gratification:** App boots immediately with a built-in animated procedural 3D character so users can test sliders before dropping their own `.glb` file.

---

## 2. Non-Negotiable Technical Constraints (Read Before Coding)
1. **Strict Pixel Crispness (No Anti-Aliasing):**
   - `WebGLRenderer` MUST be initialized with `{ antialias: false, alpha: true, preserveDrawingBuffer: false }`.
   - All offscreen `WebGLRenderTarget` instances MUST use `minFilter: THREE.NearestFilter`, `magFilter: THREE.NearestFilter`, `generateMipmaps: false`, and `samples: 0`.
   - Display `<canvas>` MUST apply CSS `image-rendering: pixelated;`.
   - Post-processing MUST run at the target pixel resolution (e.g., `64x64` or `128x128`), NOT at screen resolution.
2. **Deterministic Frame Capture (No `requestAnimationFrame` Recording):**
   - Exporting frames MUST NEVER rely on real-time playback or `requestAnimationFrame`.
   - Frame stepping MUST synchronously set `mixer.setTime(t)`, call `mixer.update(0)`, call `modelRoot.updateMatrixWorld(true)`, render the target passes, and read pixels via `renderer.readRenderTargetPixels(...)`.
   - Remember WebGL `readRenderTargetPixels` returns rows bottom-to-top; MUST flip Y-axis when copying into 2D Canvas `ImageData`.
3. **Auto-Fit Bounding Box:**
   - Upon loading any `.glb/.gltf`, compute its `THREE.Box3`, uniformly scale it to fit inside a normalized unit height (`2.0` world units), center X/Z at `0`, and align bottom `min.y` to `0`.
   - Add 20% padding to the orthographic frustum to prevent limb clipping during animations.
4. **Strict Separation of Concerns:**
   - React components NEVER import `three` directly or hold Three.js object references.
   - All WebGL lifecycle, scene graph, shaders, and resource disposal live strictly inside `src/core/`.
   - Zustand (`useEditorStore`) is the single source of truth; `PixelEngine` subscribes to store changes or receives typed config updates.

---

## 3. Tech Stack & Directory Structure
- **Framework:** Vite + React 18 + TypeScript (strict mode)
- **Styling:** Tailwind CSS (dark tool theme, `lucide-react` icons)
- **State:** Zustand
- **3D Engine:** Native `three` + `@types/three` (using `GLTFLoader` from `three/examples/jsm/loaders/GLTFLoader.js`)
- **Export:** `jszip` (PNG + JSON + Normal Map bundle) and `gifenc` (fast client-side GIF encoding)

```text
src/
├── core/
│   ├── PixelEngine.ts          # Main Three.js engine, camera rig, render pipeline
│   ├── ProceduralDemo.ts       # Built-in animated 3D knight/robot (Three.js primitives + AnimationClips)
│   ├── palettes.ts             # Built-in retro palettes (HEX/RGB arrays)
│   ├── SpriteExporter.ts       # Deterministic multi-angle capture, atlas packing, JSON/ZIP/GIF
│   └── shaders/
│       ├── fullscreen.vert.glsl
│       └── pixelPost.frag.glsl # Outline, toon stepping, Bayer dithering, palette quantization
├── store/
│   └── useEditorStore.ts       # Zustand state & actions
├── components/
│   ├── Viewport.tsx            # Canvas host, drag-and-drop overlay, playback scrubber
│   ├── LeftPanel.tsx           # Demo model selector, clip selector, camera presets, rotation
│   ├── RightPanel.tsx          # Resolution, outline, dithering, palette, lighting controls
│   └── ExportModal.tsx         # Live sprite sheet preview, export config, Free/Pro gate
├── types/
│   └── engine.ts               # Shared TypeScript types for engine/exporter
└── App.tsx
```

---

## 4. Core State Definition (`src/store/useEditorStore.ts`)

```ts
export type CameraPreset = 'side' | 'isometric' | 'topdown' | 'front';
export type ExportDirections = 1 | 4 | 8;
export type DebugChannel = 'final' | 'raw' | 'outline' | 'normal' | 'quad';
export type PixelResolution = 32 | 48 | 64 | 96 | 128 | 256;

export interface AnimationClipMeta {
  name: string;
  duration: number;
}

export interface PixelShaderParams {
  resolution: PixelResolution;     // Output frame size (square: N x N)
  outlineEnabled: boolean;
  outlineColor: string;            // Hex e.g. '#111116'
  outlineThickness: 1 | 2;         // In pixel-art pixels
  innerEdgeStrength: number;       // 0.0 to 1.0 (depth/normal edge sensitivity)
  ditherStrength: number;          // 0.0 to 1.0 (4x4 Bayer matrix)
  colorSteps: number;              // 2 to 16 (posterization if paletteId === 'none')
  paletteId: string;               // 'none' | 'pico8' | 'gameboy' | 'endesga32' | 'sweetie16' | 'apollo'
  alphaThreshold: number;          // 0.1 to 0.9 (hard binary alpha cutoff, default 0.5)
}

export interface CameraRigParams {
  preset: CameraPreset;
  yawDeg: number;                  // 0 to 360 horizontal rotation
  pitchDeg: number;                // 0 to 85 vertical elevation
  zoom: number;                    // 0.5 to 2.5 orthographic zoom
  offsetY: number;                 // -1.0 to 1.0 vertical framing nudge
}

export interface LightingParams {
  keyAzimuthDeg: number;           // 0 to 360
  keyElevationDeg: number;         // 10 to 85
  keyIntensity: number;            // 0.5 to 3.0
  ambientIntensity: number;        // 0.1 to 1.5
}

export interface ExportParams {
  fps: 6 | 8 | 12 | 16 | 24;
  directions: ExportDirections;
  includeNormalMap: boolean;
  includeJsonAtlas: boolean;
  atlasFormat: 'generic' | 'phaser' | 'godot';
}

export interface EditorState {
  // Model & Playback
  modelName: string;
  clips: AnimationClipMeta[];
  activeClipIndex: number;
  isPlaying: boolean;
  playbackSpeed: number;           // 0.25 to 2.0
  currentTime: number;             // Seconds within active clip

  // Render Config
  camera: CameraRigParams;
  shader: PixelShaderParams;
  lighting: LightingParams;
  exportConfig: ExportParams;

  // UI & Debug
  bgMode: 'checker' | 'dark' | 'green';
  debugChannel: DebugChannel;      // Press 'D' to toggle 'final' <-> 'quad'

  // Actions
  setModelMeta: (name: string, clips: AnimationClipMeta[]) => void;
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
```

---

## 5. `PixelEngine` Interface Design (`src/core/PixelEngine.ts`)

```ts
export interface CapturedFrame {
  width: number;
  height: number;
  /** Top-to-bottom RGBA pixel data (ready for Canvas ImageData) */
  rgba: Uint8ClampedArray;
}

export interface PixelEngineOptions {
  container: HTMLElement;
  initialState: Pick<EditorState, 'camera' | 'shader' | 'lighting' | 'debugChannel'>;
  onTimeUpdate?: (time: number) => void;
}

export interface IPixelEngine {
  /** Load default built-in animated procedural 3D character */
  loadProceduralDemo(): AnimationClipMeta[];

  /** Load user-provided .glb or .gltf file (auto-normalizes scale & bottom alignment) */
  loadModelFromFile(file: File): Promise<{ name: string; clips: AnimationClipMeta[] }>;

  /** Switch active AnimationClip and reset time to 0 */
  setActiveClip(index: number): void;

  /** Scrub or play animation */
  setPlaying(playing: boolean): void;
  setPlaybackSpeed(speed: number): void;
  seekTime(seconds: number): void;

  /** Sync state slices from Zustand without recreating WebGL context */
  syncCamera(params: CameraRigParams): void;
  syncShader(params: PixelShaderParams): void;
  syncLighting(params: LightingParams): void;
  setDebugChannel(channel: DebugChannel): void;

  /** Handle container resize cleanly */
  resize(width: number, height: number): void;

  /**
   * Deterministic single-frame capture for SpriteExporter.
   * Temporarily overrides animation time & camera yaw, renders offscreen,
   * returns Y-flipped RGBA buffer, then restores previous viewport state.
   */
  captureFrame(options: {
    clipIndex: number;
    timeSeconds: number;
    yawDeg: number;
    mode: 'pixelated' | 'normal';
  }): CapturedFrame;

  /** Clean up animation loop, geometries, materials, render targets, and DOM canvas */
  dispose(): void;
}
```

### Multi-Pass Render Pipeline Inside `PixelEngine`
1. **Render Target Allocation (`N x N`, where `N = shader.resolution`):**
   - `sceneTarget`: `WebGLRenderTarget(N, N)` with `NearestFilter`, `RGBAFormat`, and attached `DepthTexture` (`UnsignedShortType` or `FloatType`).
   - `normalTarget`: `WebGLRenderTarget(N, N)` with `NearestFilter`, used when `debugChannel === 'quad'`, `debugChannel === 'normal'`, or exporting Normal Maps.
   - `postTarget`: `WebGLRenderTarget(N, N)` with `NearestFilter` (holds final pixel-art output so `captureFrame` can read directly from it).
2. **Pass 1 (3D Scene Pass):**
   - Render `scene` with `OrthographicCamera` into `sceneTarget` (clear alpha = `0.0`).
   - If `innerEdgeStrength > 0` or normal map requested: swap `scene.overrideMaterial = normalMaterial` (`THREE.MeshNormalMaterial`) and render into `normalTarget`, then restore `scene.overrideMaterial = null`.
3. **Pass 2 (Pixel Post-Process Pass):**
   - Render fullscreen triangle/quad into `postTarget` using `pixelPost.frag.glsl` sampling `sceneTarget.texture` and `normalTarget.texture`.
4. **Pass 3 (Display Blit):**
   - Blit `postTarget` onto the display canvas keeping 1:1 aspect ratio centered with crisp integer-friendly nearest-neighbor scaling.
   - When `debugChannel === 'quad'`, draw a 2x2 grid showing: Top-Left `raw`, Top-Right `pixelated final`, Bottom-Left `outline mask`, Bottom-Right `normal map`.

---

## 6. Pixel & Outline Shader Specification (`src/core/shaders/pixelPost.frag.glsl`)

### Uniforms
```glsl
uniform sampler2D tColor;        // Pass 1 low-res scene RGBA
uniform sampler2D tNormal;       // Pass 1 view-space normals (RGB) + alpha
uniform vec2 uResolution;        // e.g. vec2(64.0, 64.0)
uniform float uAlphaThreshold;   // Default 0.5
uniform bool uOutlineEnabled;
uniform vec3 uOutlineColor;      // Linear or sRGB normalized 0..1
uniform int uOutlineThickness;   // 1 or 2
uniform float uInnerEdgeStrength;// 0.0 .. 1.0
uniform float uDitherStrength;   // 0.0 .. 1.0
uniform float uColorSteps;       // 2.0 .. 16.0
uniform int uPaletteSize;        // 0 = disabled, max 64
uniform vec3 uPalette[64];       // Palette RGB colors (0..1)
uniform int uOutputMode;         // 0 = final, 1 = raw, 2 = outlineOnly, 3 = normalPixelated
```

### Exact Fragment Algorithm (Execute in Order)
1. **Snap UV & Binary Alpha:**
   - Compute `vec2 texel = 1.0 / uResolution;` and sample `vec4 center = texture2D(tColor, vUv);`.
   - `bool isSolid = center.a >= uAlphaThreshold;`
2. **Outer 1px/2px Silhouette Outline:**
   - If `!isSolid` and `uOutlineEnabled`:
     - Sample 4-connected neighbors (`+x, -x, +y, -y`) at distance `1..uOutlineThickness` texels.
     - If ANY neighbor has `alpha >= uAlphaThreshold`, output `vec4(uOutlineColor, 1.0)` and return immediately.
   - If `!isSolid` and no solid neighbor: `discard;` (output strict `vec4(0.0)` transparent background — NO semi-transparent halo).
3. **Optional Normal-Mode Output (`uOutputMode == 3`):**
   - Output crisp quantized/flat view-space normal `vec4(texture2D(tNormal, vUv).rgb, 1.0)` masked strictly by `isSolid` (matching sprite silhouette).
4. **Inner Crease Edge Detection (Optional when `uInnerEdgeStrength > 0.0`):**
   - Compare `tNormal` at `vUv` with right (`+x`) and up (`+y`) neighbors (only if neighbor is also solid).
   - If normal dot product difference exceeds threshold controlled by `uInnerEdgeStrength`, darken `color` by 40% to carve crisp pixel details on overlapping limbs/armor.
5. **4x4 Bayer Ordered Dithering:**
   - Compute pixel coordinate `ivec2 p = ivec2(floor(vUv * uResolution));`
   - Look up normalized Bayer 4x4 threshold `bayer` in range `[-0.5, +0.5]`.
   - Apply `vec3 dithered = clamp(color + (bayer * uDitherStrength / max(uColorSteps, 4.0)), 0.0, 1.0);`
6. **Color Quantization / Palette Mapping:**
   - If `uPaletteSize > 0`: loop `i = 0 .. 63` (break when `i >= uPaletteSize`), find nearest color in `uPalette` using weighted perceptual RGB distance (`vec3(0.299, 0.587, 0.114)` weights) to avoid muddy greens/browns.
   - Else (`uPaletteSize == 0`): posterize `floor(dithered * uColorSteps + 0.5) / uColorSteps`.
7. **Final Output:**
   - Always output strict `alpha = 1.0` for solid/outline pixels and `0.0` for empty pixels.

---

## 7. Deterministic Exporter Specification (`src/core/SpriteExporter.ts`)
- **Frame Count:** `totalFrames = Math.max(1, Math.round(clip.duration * exportConfig.fps))`
- **Direction Angles:**
  - `1`: `[currentYaw]`
  - `4`: `[0, 90, 180, 270]` (offsets from `currentYaw`)
  - `8`: `[0, 45, 90, 135, 180, 225, 270, 315]`
- **Atlas Layout:**
  - Columns = `totalFrames`, Rows = `directions`.
  - Canvas size = `(totalFrames * resolution) x (directions * resolution)`.
  - Row order top-to-bottom matches direction angle array.
- **JSON Metadata Schema (`generic` / `phaser` compatible):**
  ```json
  {
    "frames": {
      "walk_dir0_00": { "frame": { "x": 0, "y": 0, "w": 64, "h": 64 }, "duration": 83 }
    },
    "meta": {
      "app": "SpriteForge 3D",
      "size": { "w": 512, "h": 512 },
      "fps": 12,
      "directions": 8
    }
  }
  ```
- **ZIP Bundle Contents:**
  - `{modelName}_{clipName}_sheet.png`
  - `{modelName}_{clipName}_normal.png` (if `includeNormalMap`)
  - `{modelName}_{clipName}.json` (if `includeJsonAtlas`)

---

## 8. Milestone Plan
- **Day 1:** Vite/TS/Tailwind scaffold, Zustand store, `PixelEngine` base scene + OrthographicCamera + auto-fit `.glb` loader + `ProceduralDemo` animated character + 3-column dark UI shell.
- **Day 2:** Offscreen `WebGLRenderTarget` pipeline + `pixelPost.frag.glsl` (outline, Bayer dither, palettes) + `D` key Quad Debug view.
- **Day 3:** `captureFrame()` deterministic stepping + `SpriteExporter.ts` multi-angle atlas generator + live sheet preview modal.
- **Day 4:** Normal Map sheet export + JSON metadata + ZIP download (`jszip`) + turntable GIF export (`gifenc`).
- **Day 5:** UI polish, keyboard shortcuts (`Space` play/pause, `D` debug, drag-to-orbit yaw), responsive viewport.
- **Day 6:** Free and Pro build editions. Free previews all export settings and gates Pro-only downloads. Pro unlocks every export and includes a standalone offline HTML build.
