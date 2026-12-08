import type { ExportParams } from '../store/useEditorStore';

export const isProEdition = import.meta.env.VITE_EDITION === 'pro';

const configuredCheckout = (import.meta.env.VITE_PRO_CHECKOUT_URL ?? '').trim();
export const checkoutUrl = /^https:\/\/[a-z\d-]+\.itch\.io\/[a-z\d][a-z\d_-]*\/?$/i.test(configuredCheckout)
  ? configuredCheckout
  : '';

export type ExportKind = 'zip' | 'png' | 'gif';

export function requiresPro(kind: ExportKind, config: ExportParams): boolean {
  if (kind === 'gif') return false;
  return config.directions > 1 ||
    (kind === 'zip' && (config.includeNormalMap || (config.includeJsonAtlas && config.atlasFormat !== 'generic')));
}
