import { isApiError } from '@cat/api-client';
import type { AppT } from '../../i18n/catalogues';

/** A failed boards request in plain words. Never shows server internals. */
export function describeBoardsError(error: unknown, t: AppT): string {
  if (!isApiError(error)) return t('boards.error.generic');
  if (error.code === 'NETWORK_ERROR') return t('boards.error.network');
  switch (error.status) {
    case 400:
      return error.fieldErrors[0]?.message
        ? t('boards.error.rejectedBecause', { reason: error.fieldErrors[0].message })
        : t('boards.error.rejected');
    case 401:
      return t('boards.error.signedOut');
    case 404:
      return t('boards.error.notFound');
    case 429:
      return error.retryAfterSeconds
        ? t('boards.error.rateLimitedFor', { seconds: error.retryAfterSeconds })
        : t('boards.error.rateLimited');
    default:
      return t('boards.error.server');
  }
}
