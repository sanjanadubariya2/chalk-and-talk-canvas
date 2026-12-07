import { BOARD_TITLE_MAX } from '@cat/api-client';

/** A board title the server will accept (API contract §4: 1 to 200 characters), or why not. */
export function checkBoardTitle(raw: string): { title: string } | { problem: string } {
  const title = raw.trim();
  if (!title) return { problem: 'Give the board a name.' };
  if (title.length > BOARD_TITLE_MAX) {
    return { problem: `Use at most ${BOARD_TITLE_MAX} characters.` };
  }
  return { title };
}
