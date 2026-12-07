import { isApiError } from '@cat/api-client';
import type { AppT } from '../i18n/catalogues';

/** A short, plain sentence for a failed capabilities check. */
export function describeCapabilitiesError(error: unknown, t: AppT): string {
  if (!isApiError(error)) return t('capabilities.error.failed');
  if (error.code === 'NETWORK_ERROR') return t('capabilities.error.network');
  if (error.code === 'UNEXPECTED_RESPONSE') {
    return error.status === 200
      ? t('capabilities.error.format')
      : t('capabilities.error.status', { status: String(error.status) });
  }
  return t('capabilities.error.code', { code: error.code, status: String(error.status) });
}
