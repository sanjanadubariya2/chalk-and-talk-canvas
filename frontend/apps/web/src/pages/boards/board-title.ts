import { BOARD_TITLE_MAX } from '@cat/api-client';
import type { AppT } from '../../i18n/catalogues';

/** A board title the server will accept (API contract §4: 1 to 200 characters), or why not. */
export function checkBoardTitle(raw: string, t: AppT): { title: string } | { problem: string } {
  const title = raw.trim();
  if (!title) return { problem: t('boards.titleCheck.empty') };
  if (title.length > BOARD_TITLE_MAX) {
    return { problem: t('boards.titleCheck.tooLong', { max: BOARD_TITLE_MAX }) };
  }
  return { title };
}
