import { useEffect, useRef } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { checkoutUrl } from '../core/edition';
import { useTranslations } from '../i18n/translations';

export function ProModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  return (
    <dialog className="export-dialog pro-dialog" ref={dialog} aria-labelledby="pro-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <header className="export-header">
        <h2 id="pro-title">{t.proUpgradeTitle}</h2>
        <button type="button" className="export-close" aria-label={t.closePro} onClick={onClose}><X size={19} /></button>
      </header>
      <div className="pro-upgrade">
        <div className="pro-comparison">
          <section>
            <h3>{t.freeEdition}</h3>
            <ul>
              <li>{t.proFreeExports}</li>
              <li>{t.proFreePreview}</li>
            </ul>
          </section>
          <section>
            <h3>Pro</h3>
            <ul>
              <li>{t.proAllFree}</li>
              <li>{t.proDirections}</li>
              <li>{t.proNormals}</li>
              <li>{t.proEngineJson}</li>
              <li>{t.proOffline}</li>
            </ul>
          </section>
        </div>
        <p>{t.proOneTime}</p>
        {checkoutUrl ? (
          <a className="export-trigger" href={checkoutUrl} target="_blank" rel="noopener noreferrer">
            {t.buyPro} <ExternalLink size={14} />
          </a>
        ) : <button className="export-trigger" type="button" disabled>{t.proCheckoutPending}</button>}
      </div>
    </dialog>
  );
}
