import { isApiError } from '@cat/api-client';
import type { AppT } from '../i18n/catalogues';

export function describeSessionError(error: unknown, t: AppT): string {
  if (isApiError(error) && error.code === 'NETWORK_ERROR') return t('auth.session.network');
  if (isApiError(error)) {
    return t('auth.session.server', { code: error.code, status: String(error.status) });
  }
  return t('auth.session.failed');
}
