import * as THREE from 'three';
import { AppError } from '../i18n/errors';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {
  AnimationClipMeta,
  CameraRigParams,
  DebugChannel,
  LightingParams,
  PixelShaderParams,
} from '../store/useEditorStore';
import type { CapturedFrame, IPixelEngine, PixelEngineOptions } from '../types/engine';
import { getPaletteRgb, hexToNormalizedRgb } from './palettes';
import { createProceduralDemo } from './ProceduralDemo';
import blitFragment from './shaders/blit.frag.glsl?raw';
import fullscreenVertex from './shaders/fullscreen.vert.glsl?raw';
import pixelPostFragment from './shaders/pixelPost.frag.glsl?raw';

export type { CapturedFrame, IPixelEngine, PixelEngineOptions } from '../types/engine';

const MODEL_HEIGHT = 2;
const FRUSTUM_PADDING = 1.2;
const POST_MODE = { final: 0, raw: 1, outline: 2, normal: 3 } as const;
type PreviewChannel = keyof typeof POST_MODE;

function createTargets(size: PixelShaderParams['resolution']) {
  const options = {
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
    samples: 0,
  };
  return {
    sceneTarget: new THREE.WebGLRenderTarget(size, size, {
      ...options,
      depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedShortType),
    }),
    normalTarget: new THREE.WebGLRenderTarget(size, size, options),
    postTarget: new THREE.WebGLRenderTarget(size, size, { ...options, depthBuffer: false }),
  };
}

function fullscreenMaterial(fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: fullscreenVertex,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
  });
}

function directionAt(yawDeg: number, pitchDeg: number) {
  const yaw = THREE.MathUtils.degToRad(yawDeg);
  const pitch = THREE.MathUtils.degToRad(pitchDeg);
  return new THREE.Vector3(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch),
  );
}

function disposeObjects(roots: THREE.Object3D[]) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  const instances = new Set<THREE.InstancedMesh>();
  const images = new Set<ImageBitmap>();

  for (const root of roots) {
    root.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
      if (object instanceof THREE.InstancedMesh) instances.add(object);
      if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
        geometries.add(object.geometry);
        const surface = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of surface) materials.add(material);
      }
    });
  }

  for (const mesh of instances) mesh.dispose();
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture) textures.add(value);
    }
    material.dispose();
  }
  for (const texture of textures) {
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) images.add(texture.image);
    texture.dispose();
  }
  for (const image of images) image.close();
  for (const geometry of geometries) geometry.dispose();
  for (const skeleton of skeletons) skeleton.dispose();
}

function playClip(mixer: THREE.AnimationMixer, clip?: THREE.AnimationClip) {
  const action = clip ? mixer.clipAction(clip).reset().setLoop(THREE.LoopRepeat, Infinity).play() : null;
  mixer.update(0);
  return action;
}

export class PixelEngine implements IPixelEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera();
  private readonly key = new THREE.DirectionalLight(0xffffff);
  private readonly ambient = new THREE.AmbientLight(0xffffff);
  private readonly model = new THREE.Group();
  private readonly resizeObserver: ResizeObserver;
  private readonly normalMaterial = new THREE.MeshNormalMaterial();
  private readonly passScene = new THREE.Scene();
  private readonly passCamera = new THREE.Camera();
  private readonly postUniforms = {
    tColor: { value: null as THREE.Texture | null },
    tNormal: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2() },
    uAlphaThreshold: { value: 0.5 },
    uOutlineEnabled: { value: true },
    uOutlineColor: { value: new THREE.Vector3() },
    uOutlineThickness: { value: 1 },
    uInnerEdgeStrength: { value: 0 },
    uDitherStrength: { value: 0 },
    uColorSteps: { value: 8 },
    uPaletteSize: { value: 0 },
    uPalette: { value: new Float32Array(64 * 3) },
    uOutputMode: { value: 0 },
  };
  private readonly blitUniforms = { tFrame: { value: null as THREE.Texture | null } };
  private readonly postMaterial = fullscreenMaterial(pixelPostFragment, this.postUniforms);
  private readonly blitMaterial = fullscreenMaterial(blitFragment, this.blitUniforms);
  private readonly triangle = new THREE.Mesh(new THREE.BufferGeometry(), this.postMaterial);
  private readonly bufferSize = new THREE.Vector2();
  private targets: ReturnType<typeof createTargets>;
  private debugChannel: DebugChannel = 'final';
  private cameraParams: CameraRigParams;
  private boundsRadius = MODEL_HEIGHT / 2;
  private ownedObjects: THREE.Object3D[] = [];
  private mixer: THREE.AnimationMixer | null = null;
  private clips: THREE.AnimationClip[] = [];
  private action: THREE.AnimationAction | null = null;
  private playing = true;
  private playbackSpeed = 1;
  private frameTime: number | undefined;
  private needsRender = true;
  private loadRequest = 0;
  private disposed = false;

  constructor(private readonly options: PixelEngineOptions) {
    this.cameraParams = options.initialState.camera;
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      preserveDrawingBuffer: false,
    });
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.className = 'viewport-canvas';
    options.container.append(this.renderer.domElement);

    this.targets = createTargets(options.initialState.shader.resolution);
    this.triangle.geometry.setAttribute('position', new THREE.Float32BufferAttribute([
      -1, -1, 0, 3, -1, 0, -1, 3, 0,
    ], 3));
    this.triangle.frustumCulled = false;
    this.passScene.add(this.triangle);

    this.scene.add(this.model, this.key, this.ambient);
    this.syncLighting(options.initialState.lighting);
    this.syncShader(options.initialState.shader);
    this.setDebugChannel(options.initialState.debugChannel);
    this.loadProceduralDemo();

    this.resize(options.container.clientWidth, options.container.clientHeight);
    this.resizeObserver = new ResizeObserver(([entry]) => {
      this.resize(entry.contentRect.width, entry.contentRect.height);
    });
    this.resizeObserver.observe(options.container);
    this.renderer.setAnimationLoop(this.render);
  }

  get clipMetadata(): AnimationClipMeta[] {
    return this.clips.map(({ name, duration }, index) => ({ name: name || `Animation ${index + 1}`, duration }));
  }

  loadProceduralDemo(): AnimationClipMeta[] {
    ++this.loadRequest;
    const { root, clips } = createProceduralDemo();
    this.replaceModel(root, clips, [root]);
    this.setActiveClip(clips.findIndex((clip) => clip.name === 'Walk'));
    this.setPlaying(true);
    return this.clipMetadata;
  }

  async loadModelFromFile(file: File, companions: readonly File[] = []) {
    if (!/\.(glb|gltf)$/i.test(file.name)) throw new AppError('errorChooseModel');

    const request = ++this.loadRequest;
    const manager = new THREE.LoadingManager();
    const byName = new Map(companions.map((asset) => [asset.name, asset]));
    const objectUrls = new Map<File, string>();
    let missingAsset: string | undefined;
    let resourceFailed = false;
    manager.onError = () => { resourceFailed = true; };
    manager.setURLModifier((url) => {
      if (/^(data:|blob:|https?:)/i.test(url)) return url;

      const filename = decodeURIComponent(url.split(/[?#]/, 1)[0]).split('/').pop() ?? url;
      const asset = byName.get(filename);
      if (!asset) {
        missingAsset = filename;
        throw new AppError('errorMissingResource', filename);
      }

      const existing = objectUrls.get(asset);
      if (existing) return existing;

      const objectUrl = URL.createObjectURL(asset);
      objectUrls.set(asset, objectUrl);
      return objectUrl;
    });

    try {
      const data = await file.arrayBuffer();
      const { scene, scenes, animations } = await new GLTFLoader(manager).parseAsync(data, '').catch(() => {
        throw missingAsset ? new AppError('errorMissingResource', missingAsset) : new AppError('errorInvalidModel');
      });
      const roots = [...new Set([scene, ...scenes])];

      try {
        if (this.disposed || request !== this.loadRequest) {
          throw new DOMException('Loading canceled', 'AbortError');
        }
        if (missingAsset) throw new AppError('errorMissingResource', missingAsset);
        if (resourceFailed) throw new AppError('errorInvalidModel');

        this.replaceModel(scene, animations, roots);
        return { name: file.name.replace(/\.(glb|gltf)$/i, ''), clips: this.clipMetadata };
      } catch (error) {
        disposeObjects(roots);
        throw error;
      }
    } finally {
      for (const url of objectUrls.values()) URL.revokeObjectURL(url);
    }
  }

  private replaceModel(root: THREE.Object3D, clips: THREE.AnimationClip[], ownedObjects: THREE.Object3D[]) {
    const bounds = new THREE.Box3().setFromObject(root);
    const size = bounds.getSize(new THREE.Vector3());
    // A horizontal plane has no height, so its longest edge supplies the frame size.
    const extent = size.y || Math.max(size.x, size.z);
    const scale = MODEL_HEIGHT / extent;
    const radius = (size.length() * scale) / 2;
    const center = bounds.getCenter(new THREE.Vector3());
    const position = new THREE.Vector3(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    if (extent <= 0 || !Number.isFinite(radius) || !position.toArray().every(Number.isFinite)) {
      throw new AppError('errorModelHeight');
    }

    // Prepare the replacement before releasing the working model.
    const mixer = new THREE.AnimationMixer(root);
    const action = playClip(mixer, clips[0]);
    this.releaseModel();
    // The wrapper keeps the file's original node transforms and animation bindings intact.
    this.model.scale.setScalar(scale);
    this.model.position.copy(position);
    this.model.add(root);
    this.boundsRadius = radius;
    this.ownedObjects = ownedObjects;
    this.mixer = mixer;
    this.clips = clips;
    this.action = action;
    this.setPlaying(clips.length > 0);
    this.syncCamera(this.cameraParams);
  }

  setActiveClip(index: number): void {
    if (!this.mixer) return;
    this.mixer.stopAllAction();
    this.action = playClip(this.mixer, this.clips[index]);
    this.needsRender = true;
  }

  setPlaying(playing: boolean): void {
    this.playing = playing;
    this.frameTime = undefined;
  }

  setPlaybackSpeed(speed: number): void {
    this.playbackSpeed = THREE.MathUtils.clamp(speed, 0.25, 2);
  }

  seekTime(seconds: number): void {
    if (!this.action || !this.mixer) return;
    this.action.time = THREE.MathUtils.clamp(seconds, 0, this.action.getClip().duration);
    this.mixer.update(0);
    this.needsRender = true;
    this.options.onTimeUpdate?.(this.action.time);
  }

  syncCamera(params: CameraRigParams): void {
    this.cameraParams = params;
    const target = new THREE.Vector3(0, MODEL_HEIGHT / 2 + params.offsetY, 0);
    const distance = Math.max(4, (this.boundsRadius + Math.abs(params.offsetY)) * 2);
    this.camera.position.copy(directionAt(params.yawDeg, params.pitchDeg)).multiplyScalar(distance).add(target);
    this.camera.lookAt(target);

    const halfFrame = this.boundsRadius * FRUSTUM_PADDING;
    this.camera.right = halfFrame;
    this.camera.left = -halfFrame;
    this.camera.top = halfFrame;
    this.camera.bottom = -halfFrame;
    this.camera.far = distance * 2;
    this.camera.zoom = params.zoom;
    this.camera.updateProjectionMatrix();
    this.needsRender = true;
  }

  syncLighting(params: LightingParams): void {
    this.key.position.copy(directionAt(params.keyAzimuthDeg, params.keyElevationDeg)).multiplyScalar(5);
    this.key.intensity = params.keyIntensity;
    this.ambient.intensity = params.ambientIntensity;
    this.needsRender = true;
  }

  syncShader(params: PixelShaderParams): void {
    if (this.targets.sceneTarget.width !== params.resolution) {
      this.disposeTargets();
      this.targets = createTargets(params.resolution);
    }

    const uniforms = this.postUniforms;
    uniforms.tColor.value = this.targets.sceneTarget.texture;
    uniforms.tNormal.value = this.targets.normalTarget.texture;
    this.blitUniforms.tFrame.value = this.targets.postTarget.texture;
    uniforms.uResolution.value.setScalar(params.resolution);
    uniforms.uAlphaThreshold.value = params.alphaThreshold;
    uniforms.uOutlineEnabled.value = params.outlineEnabled;
    uniforms.uOutlineColor.value.fromArray(hexToNormalizedRgb(params.outlineColor));
    uniforms.uOutlineThickness.value = params.outlineThickness;
    uniforms.uInnerEdgeStrength.value = params.innerEdgeStrength;
    uniforms.uDitherStrength.value = params.ditherStrength;
    uniforms.uColorSteps.value = params.colorSteps;

    const colors = getPaletteRgb(params.paletteId);
    uniforms.uPaletteSize.value = colors.length;
    for (const [index, rgb] of colors.entries()) uniforms.uPalette.value.set(rgb, index * 3);
    this.needsRender = true;
  }

  setDebugChannel(channel: DebugChannel): void {
    this.debugChannel = channel;
    this.needsRender = true;
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(Math.round(width), Math.round(height), false);
    this.needsRender = true;
  }

  captureFrame({ clipIndex, timeSeconds, yawDeg, mode }: Parameters<IPixelEngine['captureFrame']>[0]): CapturedFrame {
    const mixer = this.mixer;
    const clip = this.clips[clipIndex];
    if (!mixer || this.disposed) throw new AppError('errorNoModel');
    if (!clip && !(clipIndex === -1 && this.clips.length === 0)) throw new AppError('errorClip');
    if (!Number.isFinite(timeSeconds) || !Number.isFinite(yawDeg)) throw new AppError('errorPose');

    const previousAction = this.action;
    const previousTime = previousAction?.time ?? 0;
    const previousClock = mixer.time;
    const previousCamera = this.cameraParams;
    const previousMode = this.postUniforms.uOutputMode.value;
    const previousTarget = this.renderer.getRenderTarget();
    const captureAction = clip ? mixer.clipAction(clip) : null;
    const switchClip = captureAction !== previousAction;
    const time = THREE.MathUtils.clamp(timeSeconds, 0, clip?.duration ?? 0);

    // Capture runs in one synchronous task. The playback flag and wall clock stay untouched.
    try {
      if (switchClip) {
        previousAction?.stop();
        captureAction?.reset().setLoop(THREE.LoopRepeat, Infinity).play();
      }
      mixer.setTime(time);
      // LoopRepeat wraps at the exact end; scrubbing and export must also sample that endpoint.
      if (captureAction) captureAction.time = time;
      mixer.update(0);
      this.model.updateMatrixWorld(true);
      this.syncCamera({ ...previousCamera, yawDeg });
      this.renderScenePasses(mode === 'normal');
      this.renderPost(mode === 'normal' ? 'normal' : 'final');

      const target = this.targets.postTarget;
      const stride = target.width * 4;
      const pixels = new Uint8Array(stride * target.height);
      this.renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels);
      const rgba = new Uint8ClampedArray(pixels.length);
      for (let row = 0; row < target.height; row++) {
        const source = (target.height - 1 - row) * stride;
        rgba.set(pixels.subarray(source, source + stride), row * stride);
      }
      // The final pass already writes display sRGB bytes. Copy them without a second conversion.
      return { width: target.width, height: target.height, rgba };
    } finally {
      if (switchClip) {
        captureAction?.stop();
        previousAction?.play();
      }
      if (previousAction) previousAction.time = previousTime;
      mixer.time = previousClock;
      mixer.update(0);
      this.model.updateMatrixWorld(true);
      this.syncCamera(previousCamera);
      this.postUniforms.uOutputMode.value = previousMode;
      this.renderer.setRenderTarget(previousTarget);
    }
  }

  private render = (time: number) => {
    const delta = this.frameTime === undefined ? 0 : Math.min((time - this.frameTime) / 1000, 0.1);
    this.frameTime = time;

    if (this.playing && this.action && this.action.getClip().duration > 0) {
      this.mixer?.update(delta * this.playbackSpeed);
      this.options.onTimeUpdate?.(this.action.time);
      this.needsRender = true;
    }

    if (this.needsRender) {
      this.renderPreview();
      this.needsRender = false;
    }
  };

  private renderScenePasses(needsNormals: boolean): void {
    const renderer = this.renderer;
    renderer.setRenderTarget(this.targets.sceneTarget);
    renderer.clear();
    renderer.render(this.scene, this.camera);

    if (needsNormals || this.postUniforms.uInnerEdgeStrength.value > 0) {
      renderer.setRenderTarget(this.targets.normalTarget);
      renderer.clear();
      this.scene.overrideMaterial = this.normalMaterial;
      try {
        renderer.render(this.scene, this.camera);
      } finally {
        this.scene.overrideMaterial = null;
      }
    }
  }

  private renderPreview(): void {
    this.renderScenePasses(this.debugChannel === 'normal' || this.debugChannel === 'quad');
    const renderer = this.renderer;
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.getDrawingBufferSize(this.bufferSize);

    if (this.debugChannel === 'quad') {
      // Reuse the post target for each debug pass and leave the final pixels in it.
      this.drawChannel('raw', 0, 1, 2);
      this.drawChannel('outline', 0, 0, 2);
      this.drawChannel('normal', 1, 0, 2);
      this.drawChannel('final', 1, 1, 2);
    } else {
      this.drawChannel(this.debugChannel, 0, 0, 1);
      if (this.debugChannel !== 'final') this.renderPost('final');
    }

    renderer.setRenderTarget(null);
  }

  private renderPost(channel: PreviewChannel): void {
    this.postUniforms.uOutputMode.value = POST_MODE[channel];
    this.triangle.material = this.postMaterial;
    this.renderer.setRenderTarget(this.targets.postTarget);
    this.renderer.clear(true, false, false);
    this.renderer.render(this.passScene, this.passCamera);
  }

  private drawChannel(channel: PreviewChannel, column: number, row: number, grid: 1 | 2): void {
    this.renderPost(channel);

    const renderer = this.renderer;
    const cellWidth = this.bufferSize.x / grid;
    const cellHeight = this.bufferSize.y / grid;
    const side = Math.floor(Math.min(cellWidth, cellHeight));
    const resolution = this.targets.postTarget.width;
    const scale = Math.floor(side / resolution);
    const size = scale > 0 ? scale * resolution : side;
    const x = Math.floor((column + 0.5) * cellWidth - size / 2);
    const y = Math.floor((row + 0.5) * cellHeight - size / 2);
    const ratio = renderer.getPixelRatio();

    renderer.setRenderTarget(null);
    renderer.setViewport(x / ratio, y / ratio, size / ratio, size / ratio);
    this.triangle.material = this.blitMaterial;
    renderer.render(this.passScene, this.passCamera);
  }

  private disposeTargets(): void {
    for (const target of Object.values(this.targets)) target.dispose();
  }

  private releaseModel(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.mixer.getRoot());
    }
    this.mixer = null;
    this.action = null;
    this.clips = [];
    this.model.clear();
    disposeObjects(this.ownedObjects);
    this.ownedObjects = [];
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    ++this.loadRequest;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.releaseModel();
    this.disposeTargets();
    this.normalMaterial.dispose();
    this.triangle.geometry.dispose();
    this.postMaterial.dispose();
    this.blitMaterial.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
