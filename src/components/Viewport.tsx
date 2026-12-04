import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { DragEvent, PointerEvent } from 'react';
import { MoveHorizontal, Pause, Play, Scan, UploadCloud } from 'lucide-react';
import { PixelEngine } from '../core/PixelEngine';
import { DEMO_NAME } from '../core/ProceduralDemo';
import { useEditorStore } from '../store/useEditorStore';
import type { AnimationClipMeta } from '../store/useEditorStore';
import type { IPixelEngine } from '../types/engine';

export interface ViewportHandle extends Pick<IPixelEngine, 'captureFrame'> {
  openFilePicker(): void;
  loadDemo(): void;
}

function selectDemo(clips: AnimationClipMeta[]) {
  const { setModelMeta, setActiveClip } = useEditorStore.getState();
  setModelMeta(DEMO_NAME, clips);
  setActiveClip(clips.findIndex(({ name }) => name === 'Walk'));
}

function Playback() {
  const clip = useEditorStore((state) => state.clips[state.activeClipIndex]);
  const time = useEditorStore((state) => state.currentTime);
  const playing = useEditorStore((state) => state.isPlaying);
  const speed = useEditorStore((state) => state.playbackSpeed);
  const duration = clip?.duration ?? 0;

  return (
    <div className="playback">
      <button
        type="button"
        className="play-button"
        disabled={!duration}
        aria-label={playing ? '暂停' : '播放'}
        title={playing ? '暂停' : '播放'}
        onClick={() => useEditorStore.getState().setPlaying(!playing)}
      >
        {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
      </button>
      <div className="timeline">
        <div className="timeline-meta">
          <span>{clip?.name ?? '时间轴'}</span>
          <span className="timeline-time">{time.toFixed(2)} / {duration.toFixed(2)} s</span>
        </div>
        <input
          type="range"
          className="range"
          aria-label="动画进度"
          min={0}
          max={duration || 1}
          step="any"
          value={time}
          disabled={!duration}
          onChange={(event) => {
            const { setPlaying, setCurrentTime } = useEditorStore.getState();
            setPlaying(false);
            setCurrentTime(event.currentTarget.valueAsNumber);
          }}
        />
      </div>
      <select
        className="speed-select"
        aria-label="播放速度"
        value={speed}
        disabled={!duration}
        onChange={(event) => useEditorStore.setState({ playbackSpeed: Number(event.currentTarget.value) })}
      >
        {[0.25, 0.5, 1, 1.5, 2].map((value) => <option key={value} value={value}>{value}×</option>)}
      </select>
    </div>
  );
}

export const Viewport = forwardRef<ViewportHandle>(function Viewport(_props, ref) {
  const stage = useRef<HTMLDivElement>(null);
  const canvasHost = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const engine = useRef<PixelEngine | null>(null);
  const loadVersion = useRef(0);
  const dragDepth = useRef(0);
  const pointer = useRef<{ id: number; x: number; yaw: number } | null>(null);
  const [dropping, setDropping] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [engineError, setEngineError] = useState('');
  const bgMode = useEditorStore((state) => state.bgMode);
  const zoom = useEditorStore((state) => state.camera.zoom);
  const debugChannel = useEditorStore((state) => state.debugChannel);
  const resolution = useEditorStore((state) => state.shader.resolution);

  useEffect(() => {
    const container = canvasHost.current;
    const surface = stage.current;
    if (!container || !surface) return;

    let instance: PixelEngine;
    let reportingTime = false;
    try {
      instance = new PixelEngine({
        container,
        initialState: useEditorStore.getState(),
        onTimeUpdate(time) {
          const state = useEditorStore.getState();
          if (time === state.currentTime) return;
          reportingTime = true;
          state.setCurrentTime(time);
          reportingTime = false;
        },
      });
    } catch {
      setEngineError('无法启动 WebGL2 预览。请检查浏览器的硬件加速设置。');
      return;
    }

    engine.current = instance;
    selectDemo(instance.clipMetadata);
    instance.setPlaybackSpeed(useEditorStore.getState().playbackSpeed);

    const unsubscribe = useEditorStore.subscribe((next, previous) => {
      if (next.camera !== previous.camera) instance.syncCamera(next.camera);
      if (next.lighting !== previous.lighting) instance.syncLighting(next.lighting);
      if (next.shader !== previous.shader) instance.syncShader(next.shader);
      if (next.debugChannel !== previous.debugChannel) instance.setDebugChannel(next.debugChannel);
      if (next.activeClipIndex !== previous.activeClipIndex) instance.setActiveClip(next.activeClipIndex);
      if (next.isPlaying !== previous.isPlaying) instance.setPlaying(next.isPlaying);
      if (next.playbackSpeed !== previous.playbackSpeed) instance.setPlaybackSpeed(next.playbackSpeed);
      if (!reportingTime && next.currentTime !== previous.currentTime) instance.seekTime(next.currentTime);
    });

    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const { camera, updateCamera } = useEditorStore.getState();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? surface.clientHeight : 1);
      updateCamera({ zoom: Math.min(2.5, Math.max(0.5, camera.zoom * Math.exp(-delta * 0.0015))) });
    };
    surface.addEventListener('wheel', wheel, { passive: false });

    return () => {
      ++loadVersion.current;
      unsubscribe();
      surface.removeEventListener('wheel', wheel);
      instance.dispose();
      engine.current = null;
    };
  }, []);

  useImperativeHandle(ref, () => ({
    captureFrame(options) {
      if (!engine.current) throw new Error('预览尚未就绪。');
      return engine.current.captureFrame(options);
    },
    openFilePicker() {
      if (engine.current) fileInput.current?.click();
    },
    loadDemo() {
      if (!engine.current) return;
      ++loadVersion.current;
      setError('');
      setLoading(false);
      selectDemo(engine.current.loadProceduralDemo());
    },
  }), []);

  async function importFiles(files: File[]) {
    const instance = engine.current;
    if (!files.length || !instance) return;

    const models = files.filter((file) => /\.(glb|gltf)$/i.test(file.name));
    if (models.length !== 1) {
      setError('请一次导入一个 .glb 或 .gltf 模型，关联资源可一同选择。');
      return;
    }

    const [model] = models;
    const version = ++loadVersion.current;
    setLoading(true);
    setError('');

    try {
      const { name, clips } = await instance.loadModelFromFile(model, files.filter((file) => file !== model));
      if (version === loadVersion.current) useEditorStore.getState().setModelMeta(name, clips);
    } catch (failure) {
      if (version === loadVersion.current) {
        const message = failure instanceof Error ? failure.message : '文件无法读取。';
        setError(`导入失败：${message}`);
      }
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }

  function enterDrop(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDropping(true);
  }

  function leaveDrop() {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDropping(false);
  }

  function dropFiles(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current = 0;
    setDropping(false);
    void importFiles(Array.from(event.dataTransfer.files));
  }

  function startOrbit(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !engine.current) return;
    pointer.current = { id: event.pointerId, x: event.clientX, yaw: useEditorStore.getState().camera.yawDeg };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function orbit(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current;
    if (!start || start.id !== event.pointerId) return;
    const yaw = Math.round(start.yaw - (event.clientX - start.x) * 0.65);
    useEditorStore.getState().updateCamera({ yawDeg: ((yaw % 360) + 360) % 360 });
  }

  return (
    <section className="viewport min-w-0 flex-1" aria-label="模型预览">
      <header className="viewport-toolbar">
        <h2><Scan size={16} /> 实时预览</h2>
        <span>{resolution} × {resolution} <b>{zoom.toFixed(2)}×</b></span>
      </header>
      <div
        ref={stage}
        className="stage"
        onDragEnter={enterDrop}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }}
        onDragLeave={leaveDrop}
        onDrop={dropFiles}
        onPointerDown={startOrbit}
        onPointerMove={orbit}
        onLostPointerCapture={() => { pointer.current = null; }}
      >
        <div className="canvas-frame">
          <div ref={canvasHost} className="canvas-host" data-bg={bgMode} />
          {debugChannel === 'quad' && (
            <div className="quad-labels">
              <span>Raw · 原图</span>
              <span>Final · 成图</span>
              <span>Outline · 描边</span>
              <span>Normal · 法线</span>
            </div>
          )}
          <div className="debug-indicator" role="status">
            <kbd>D</kbd> {debugChannel === 'quad' ? '四宫格' : '调试'}
          </div>
        </div>
        {engineError && <div className="stage-notice" role="alert">{engineError}</div>}
        {error && !dropping && <div className="stage-notice error-notice" role="alert">{error}</div>}
        {loading && <div className="stage-notice" role="status">正在读取模型…</div>}
        {dropping && (
          <div className="drop-overlay">
            <UploadCloud size={28} />
            <span>放开以导入 .glb 或 .gltf</span>
          </div>
        )}
        <div className="stage-help"><MoveHorizontal size={14} /> 拖动旋转 <span>·</span> 滚轮缩放</div>
      </div>
      <Playback />
      <input
        type="file"
        ref={fileInput}
        hidden
        multiple
        accept=".glb,.gltf,.bin,.ktx2,.dds,image/*"
        onChange={(event) => {
          const input = event.currentTarget;
          void importFiles(Array.from(input.files ?? []));
          input.value = '';
        }}
      />
    </section>
  );
});
