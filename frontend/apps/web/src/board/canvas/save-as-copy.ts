import {
  BOARD_TITLE_MAX,
  createBoard,
  deleteBoard,
  putBoardDocument,
  type ApiClient,
} from '@cat/api-client';
import type { PersistenceSession } from '@cat/canvas-engine';

/** "My board" → "My board (copy)", within the title limit. */
export function copyTitle(title: string | undefined): string {
  const base = title?.trim() || 'Untitled board';
  const suffix = ' (copy)';
  return base.length + suffix.length <= BOARD_TITLE_MAX
    ? base + suffix
    : base.slice(0, BOARD_TITLE_MAX - suffix.length).trimEnd() + suffix;
}

/**
 * Saves the current document as a new board (persistence.md §6): `POST /boards`, then `PUT` the
 * snapshot with the new board's id and revision. Resolves with the new board's id. If the `PUT`
 * fails, the empty new board is removed again (best effort).
 */
export async function saveAsCopy(
  client: ApiClient,
  session: Pick<PersistenceSession, 'snapshot'>,
  title: string | undefined,
): Promise<string> {
  const snapshot = session.snapshot();
  const board = await createBoard(client, copyTitle(title));
  try {
    await putBoardDocument(client, board.id, { ...snapshot, boardId: board.id }, board.revision);
  } catch (error) {
    await deleteBoard(client, board.id).catch(() => undefined);
    throw error;
  }
  return board.id;
}
