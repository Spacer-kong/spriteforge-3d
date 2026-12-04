import { useEffect, useRef, useState } from 'react';
import { ExternalLink, KeyRound, X } from 'lucide-react';
import { activateProLicense, checkoutUrl } from '../core/license';
import { errorText } from '../i18n/errors';
import { useTranslations } from '../i18n/translations';
import { useEditorStore } from '../store/useEditorStore';

export function ProModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations();
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [key, setKey] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => {
      request.current?.abort();
      node?.close();
    };
  }, []);

  async function activate() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      await activateProLicense(key, controller.signal);
      if (!controller.signal.aborted) {
        useEditorStore.setState({ isProUnlocked: true });
        onClose();
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <dialog className="export-dialog pro-dialog" ref={dialog} aria-labelledby="pro-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <header className="export-header">
        <h2 id="pro-title">{t.unlockPro}</h2>
        <button type="button" className="export-close" aria-label={t.closePro} onClick={onClose}><X size={19} /></button>
      </header>
      <form className="pro-form" onSubmit={(event) => { event.preventDefault(); void activate(); }}>
        <p>{t.proFeatures}</p>
        <label>
          <span>{t.licenseKey}</span>
          <input type="password" autoComplete="off" spellCheck={false} autoCapitalize="none"
            value={key} onChange={(event) => setKey(event.currentTarget.value)} required />
        </label>
        {Boolean(error) && <p className="export-error" role="alert">{errorText(t, error, 'errorLicenseUnavailable')}</p>}
        <div className="pro-form-actions">
          {checkoutUrl && (
            <a className="preset-button" href={checkoutUrl} target="_blank" rel="noopener noreferrer">
              {t.buyPro} <ExternalLink size={13} />
            </a>
          )}
          <button type="submit" className="export-trigger" disabled={busy}>
            <KeyRound size={15} /> {busy ? t.validatingLicense : t.activate}
          </button>
        </div>
      </form>
    </dialog>
  );
}
