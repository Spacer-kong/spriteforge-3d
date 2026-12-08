import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Box, Download } from 'lucide-react';
import { LeftPanel } from './components/LeftPanel';
import { RightPanel } from './components/RightPanel';
import { Viewport } from './components/Viewport';
import type { ViewportHandle } from './components/Viewport';
import { useTranslations } from './i18n/translations';
import { useEditorStore } from './store/useEditorStore';
import { isProEdition } from './core/edition';
import feedbackTemplate from '../.github/ISSUE_TEMPLATE/feedback.md?raw';

const ExportModal = lazy(() => import('./components/ExportModal').then(({ ExportModal }) => ({ default: ExportModal })));
const feedbackQuery = new URLSearchParams({
  title: '[Bug/Feedback] ',
  template: 'feedback.md',
  body: feedbackTemplate.split(/^---\s*$/m)[2].trim(),
});
const feedbackUrl = `https://github.com/${import.meta.env.VITE_FEEDBACK_REPO}/issues/new?${feedbackQuery}`;

export default function App() {
  const t = useTranslations();
  const language = useEditorStore((state) => state.language);
  const setLanguage = useEditorStore((state) => state.setLanguage);
  const viewport = useRef<ViewportHandle>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const modelReady = useEditorStore((state) => Boolean(state.modelName));

  useEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
  }, [language]);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (exportOpen || event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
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
  }, [exportOpen]);

  return (
    <div className="editor w-screen overflow-x-hidden">
      <header className="app-header flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="app-icon"><Box size={20} strokeWidth={2.2} /></div>
          <h1>SpriteForge <span>3D</span>{isProEdition && <span className="pro-badge brand-pro">PRO</span>}</h1>
        </div>
        <div className="header-actions">
          <a className="feedback-link" href={feedbackUrl} target="_blank" rel="noopener noreferrer">{t.feedback}</a>
          <div className="language-switch" role="group" aria-label={t.language}>
            <button type="button" lang="en" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>EN</button>
            <span aria-hidden="true">/</span>
            <button type="button" lang="zh-CN" aria-pressed={language === 'zh'} onClick={() => setLanguage('zh')}>中文</button>
          </div>
          <button type="button" className="export-trigger" disabled={!modelReady} onClick={() => setExportOpen(true)}>
            <Download size={16} /> {t.exportSprites}
          </button>
        </div>
      </header>

      <main className="editor-grid">
        <LeftPanel
          onImport={() => viewport.current?.openFilePicker()}
          onLoadDemo={() => viewport.current?.loadDemo()}
        />
        <Viewport ref={viewport} />
        <RightPanel />
      </main>
      {exportOpen && viewport.current && (
        <Suspense fallback={<div className="export-loading" role="status">{t.generatingAtlas}</div>}>
          <ExportModal engine={viewport.current} onClose={() => setExportOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
