import {
  fetchSharedDocument,
  sharedAssetContentPath,
  sharedDocumentQueryKey,
} from '@cat/api-client';
import { EngineCore, createUuidV7Generator, migrateDocument } from '@cat/canvas-engine';
import { CanvasView, createTextLayout } from '@cat/canvas-engine/view';
import { Button, Spinner } from '@cat/ui';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo } from 'react';
import { useApiClient } from '../../api/api-client-context';
import { useAppT } from '../../i18n/use-app-t';
import { describeBoardsError } from '../../pages/boards/describe-boards-error';
import { READ_ONLY_TOOL } from './read-only-tool';

export interface SharedBoardCanvasProps {
  token: string;
  /** Called when the link stops working while the page is open (revoked, expired or deleted). */
  onGone(): void;
}

/**
 * The read-only canvas behind a view link (A1-T7, sharing.md §4 and §9), loaded on demand with
 * the renderer. The document comes from `GET /shared/{token}/document` and is never saved: there
 * is no persistence session and the tool ignores input. Assets load only through the link.
 */
export default function SharedBoardCanvas({ token, onGone }: SharedBoardCanvasProps) {
  const t = useAppT();
  const client = useApiClient();
  const text = useMemo(() => createTextLayout(), []);
  const document = useQuery({
    queryKey: sharedDocumentQueryKey(token),
    // Older documents are migrated and every document is validated before it is drawn.
    queryFn: async ({ signal }) => {
      const shared = await fetchSharedDocument(client, token, signal);
      return shared && migrateDocument(shared.doc).doc;
    },
    staleTime: Infinity,
    retry: false,
  });
  const engine = useMemo(
    () =>
      document.data
        ? new EngineCore(document.data, { measureText: text.measureText }, createUuidV7Generator())
        : null,
    [document.data, text],
  );
  useEffect(() => () => engine?.dispose(), [engine]);
  useEffect(() => {
    if (document.data === null) onGone();
  }, [document.data, onGone]);
  const resolveAsset = useCallback(
    (assetId: string) => {
      const path = sharedAssetContentPath(token, assetId);
      return Promise.resolve(path ? new URL(path, window.location.origin).href : null);
    },
    [token],
  );

  if (document.isError) {
    return (
      <div role="alert" className="absolute inset-0 grid place-items-center p-4">
        <div className="grid max-w-sm justify-items-start gap-2 rounded-xl border border-border bg-surface p-4 shadow-md">
          <p className="text-sm">
            The board couldn’t be opened. {describeBoardsError(document.error, t)}
          </p>
          <Button size="sm" onClick={() => void document.refetch()}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <CanvasView
        engine={engine}
        pageId={null}
        tool={READ_ONLY_TOOL}
        layoutText={text.layout}
        resolveAsset={resolveAsset}
        aria-label="Shared board, read-only"
        className="bg-canvas"
        containerStyle={{ position: 'absolute', inset: 0 }}
      />
      {!engine && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <Spinner label="Opening the board" />
        </div>
      )}
    </>
  );
}
