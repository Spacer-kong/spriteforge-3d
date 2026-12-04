import type { Messages } from './translations';

export type ErrorKey = Extract<keyof Messages, `error${string}`>;

export class AppError extends Error {
  constructor(readonly key: ErrorKey, readonly detail = '') {
    super(detail || key);
  }
}

export function errorText(t: Messages, failure: unknown, fallback: ErrorKey): string {
  return failure instanceof AppError ? t[failure.key].replace('{detail}', () => failure.detail) : t[fallback];
}
