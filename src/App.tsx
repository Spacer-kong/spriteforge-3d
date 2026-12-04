import { useEffect, useRef } from 'react';
import { Box } from 'lucide-react';
import { LeftPanel } from './components/LeftPanel';
import { RightPanel } from './components/RightPanel';
import { Viewport } from './components/Viewport';
import type { ViewportHandle } from './components/Viewport';
import { useEditorStore } from './store/useEditorStore';

export default function App() {
  const viewport = useRef<ViewportHandle>(null);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element &&
        event.target.closest('input, select, textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return;

      const state = useEditorStore.getState();
      if (event.key.toLowerCase() === 'd') {
        event.preventDefault();
        state.toggleDebugQuad();
      } else if (event.code === 'Space' && state.clips[state.activeClipIndex]?.duration) {
        event.preventDefault();
        state.setPlaying(!state.isPlaying);
      }
    }

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  return (
    <div className="editor w-screen overflow-x-hidden">
      <header className="app-header flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="app-icon"><Box size={20} strokeWidth={2.2} /></div>
          <h1>SpriteForge <span>3D</span></h1>
        </div>
        <p className="workspace-label">精灵图工作台</p>
      </header>

      <main className="editor-grid">
        <LeftPanel
          onImport={() => viewport.current?.openFilePicker()}
          onLoadDemo={() => viewport.current?.loadDemo()}
        />
        <Viewport ref={viewport} />
        <RightPanel />
      </main>
    </div>
  );
}
