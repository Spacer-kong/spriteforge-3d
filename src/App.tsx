import { useRef } from 'react';
import { Box } from 'lucide-react';
import { LeftPanel } from './components/LeftPanel';
import { RightPanel } from './components/RightPanel';
import { Viewport } from './components/Viewport';
import type { ViewportHandle } from './components/Viewport';

export default function App() {
  const viewport = useRef<ViewportHandle>(null);

  return (
    <div className="editor">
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
