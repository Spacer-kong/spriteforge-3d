import { AppError } from '../i18n/errors';
import type { ExportParams } from '../store/useEditorStore';

const STORAGE_KEY = 'spriteforge.pro';
const VALIDATE_URL = 'https://api.lemonsqueezy.com/v1/licenses/validate';
const productId = (import.meta.env.VITE_PRO_PRODUCT_ID ?? '').trim();
const devKey = import.meta.env.DEV ? (import.meta.env.VITE_DEV_BYPASS_KEY ?? '').trim() : '';
const configuredCheckout = (import.meta.env.VITE_PRO_CHECKOUT_URL ?? '').trim();
export const checkoutUrl = URL.canParse(configuredCheckout) && new URL(configuredCheckout).protocol === 'https:'
  ? configuredCheckout
  : '';

type License = { kind: 'dev' } | { kind: 'product'; productId: string; expiresAt: string | null };
type LicenseResponse = {
  valid?: boolean;
  license_key?: { status?: string; expires_at?: string | null } | null;
  meta?: { product_id?: number } | null;
};
export type ExportKind = 'zip' | 'png' | 'gif';

export function requiresPro(kind: ExportKind, config: ExportParams): boolean {
  if (kind === 'gif') return false;
  return config.directions > 1 ||
    (kind === 'zip' && (config.includeNormalMap || (config.includeJsonAtlas && config.atlasFormat !== 'generic')));
}

function isCurrent(expiresAt: unknown): boolean {
  return expiresAt === null || (typeof expiresAt === 'string' && Date.parse(expiresAt) > Date.now());
}

export function hasStoredProLicense(): boolean {
  try {
    const license = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as License | null;
    if (license?.kind === 'dev') return Boolean(devKey);
    return license?.kind === 'product' && Boolean(productId) &&
      license.productId === productId && isCurrent(license.expiresAt);
  } catch {
    return false;
  }
}

export async function activateProLicense(input: string, signal: AbortSignal): Promise<void> {
  const key = input.trim();
  if (!key) throw new AppError('errorLicenseEmpty');
  signal.throwIfAborted();
  const license: License = devKey && key === devKey
    ? { kind: 'dev' }
    : await validateProductLicense(key, signal);
  signal.throwIfAborted();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(license));
  } catch {
    throw new AppError('errorLicenseStorage');
  }
}

async function validateProductLicense(key: string, signal: AbortSignal): Promise<License> {
  if (!productId) throw new AppError('errorLicenseSetup');

  let response: Response;
  try {
    response = await fetch(VALIDATE_URL, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: new URLSearchParams({ license_key: key }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      credentials: 'omit',
      redirect: 'error',
    });
  } catch {
    signal.throwIfAborted();
    throw new AppError('errorLicenseUnavailable');
  }

  if (response.status === 429 || response.status >= 500) throw new AppError('errorLicenseUnavailable');
  if (!response.ok) throw new AppError('errorLicenseInvalid');

  const data = await response.json().catch(() => null) as LicenseResponse | null;
  if (!data) throw new AppError('errorLicenseUnavailable');
  const keyInfo = data.license_key;
  if (data.valid !== true || !keyInfo || (keyInfo.status !== 'active' && keyInfo.status !== 'inactive') ||
      keyInfo.expires_at === undefined || !isCurrent(keyInfo.expires_at)) {
    throw new AppError('errorLicenseInvalid');
  }
  if (String(data.meta?.product_id) !== productId) throw new AppError('errorLicenseProduct');
  return { kind: 'product', productId, expiresAt: keyInfo.expires_at };
}
