import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {
  AnimationClipMeta,
  CameraRigParams,
  DebugChannel,
  LightingParams,
  PixelShaderParams,
} from '../store/useEditorStore';
import type { CapturedFrame, IPixelEngine, PixelEngineOptions } from '../types/engine';
import { createProceduralDemo } from './ProceduralDemo';

export type { CapturedFrame, IPixelEngine, PixelEngineOptions } from '../types/engine';

const MODEL_HEIGHT = 2;
const FRUSTUM_PADDING = 1.2;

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
  const images = new Set<ImageBitmap>();

  for (const root of roots) {
    root.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
      if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
        geometries.add(object.geometry);
        const surface = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of surface) materials.add(material);
      }
    });
  }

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

export class PixelEngine implements IPixelEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera();
  private readonly key = new THREE.DirectionalLight(0xffffff);
  private readonly ambient = new THREE.AmbientLight(0xffffff);
  private readonly model = new THREE.Group();
  private readonly resizeObserver: ResizeObserver;
  private cameraParams: CameraRigParams;
  private aspect = 1;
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
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.className = 'viewport-canvas';
    this.renderer.domElement.setAttribute('aria-label', '3D 模型预览');
    options.container.append(this.renderer.domElement);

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
    if (!/\.(glb|gltf)$/i.test(file.name)) throw new Error('请选择 .glb 或 .gltf 模型文件。');

    const request = ++this.loadRequest;
    const manager = new THREE.LoadingManager();
    const byName = new Map(companions.map((asset) => [asset.name, asset]));
    const objectUrls = new Map<File, string>();
    let missingAsset: string | undefined;
    manager.setURLModifier((url) => {
      if (/^(data:|blob:|https?:)/i.test(url)) return url;

      const filename = decodeURIComponent(url.split(/[?#]/, 1)[0]).split('/').pop() ?? url;
      const asset = byName.get(filename);
      if (!asset) {
        missingAsset = filename;
        throw new Error(`缺少资源文件 ${filename}，请和模型一同导入。`);
      }

      const existing = objectUrls.get(asset);
      if (existing) return existing;

      const objectUrl = URL.createObjectURL(asset);
      objectUrls.set(asset, objectUrl);
      return objectUrl;
    });

    try {
      const { scene, scenes, animations } = await new GLTFLoader(manager).parseAsync(await file.arrayBuffer(), '');
      const roots = [...new Set([scene, ...scenes])];

      try {
        if (this.disposed || request !== this.loadRequest) {
          throw new DOMException('加载已取消', 'AbortError');
        }
        if (missingAsset) throw new Error(`缺少资源文件 ${missingAsset}，请和模型一同导入。`);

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
    if (size.y <= 0 || !Number.isFinite(size.length())) {
      throw new Error('模型没有可用于自动取景的有效高度。');
    }

    const center = bounds.getCenter(new THREE.Vector3());
    const scale = MODEL_HEIGHT / size.y;
    this.releaseModel();
    // The wrapper keeps the file's original node transforms and animation bindings intact.
    this.model.scale.setScalar(scale);
    this.model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    this.model.add(root);
    this.boundsRadius = (size.length() * scale) / 2;
    this.ownedObjects = ownedObjects;
    this.mixer = new THREE.AnimationMixer(root);
    this.clips = clips;
    this.setActiveClip(clips.length ? 0 : -1);
    this.setPlaying(clips.length > 0);
    this.syncCamera(this.cameraParams);
  }

  setActiveClip(index: number): void {
    this.mixer?.stopAllAction();
    const clip = this.clips[index];
    this.action = clip && this.mixer ? this.mixer.clipAction(clip).reset().setLoop(THREE.LoopRepeat, Infinity).play() : null;
    this.mixer?.update(0);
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
    this.camera.right = halfFrame * Math.max(1, this.aspect);
    this.camera.left = -this.camera.right;
    this.camera.top = halfFrame * Math.max(1, 1 / this.aspect);
    this.camera.bottom = -this.camera.top;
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

  // Day 2: pixel post-processing and the debug quad.
  syncShader(_params: PixelShaderParams): void {}
  setDebugChannel(_channel: DebugChannel): void {}

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(Math.round(width), Math.round(height), false);
    this.aspect = width / height;
    this.syncCamera(this.cameraParams);
  }

  // Day 3: deterministic offscreen capture for SpriteExporter.
  captureFrame(_options: Parameters<IPixelEngine['captureFrame']>[0]): CapturedFrame {
    throw new Error('帧捕获将在 Day 3 接入。');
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
      this.renderer.render(this.scene, this.camera);
      this.needsRender = false;
    }
  };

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
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
