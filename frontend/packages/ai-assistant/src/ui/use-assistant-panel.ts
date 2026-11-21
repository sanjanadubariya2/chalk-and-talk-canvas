import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AiAssistantClient } from '../client/types';
import { createAssistantSession, type AssistantSession } from '../state/assistant-session';
import {
  initialPanelState,
  panelReducer,
  type PanelEvent,
  type PanelState,
} from '../state/panel-machine';

export interface UseAssistantPanelOptions {
  readonly client: AiAssistantClient | null;
  /** `capabilities.features.ai` from the server. */
  readonly aiEnabled: boolean;
  readonly flushPendingSave?: () => Promise<void>;
}

/** The panel is usable with a live client when the server has AI enabled, or with a demo client. */
export function isPanelEnabled(client: AiAssistantClient | null, aiEnabled: boolean): boolean {
  return client !== null && (client.mode === 'demo' || aiEnabled);
}

export function useAssistantPanel({
  client,
  aiEnabled,
  flushPendingSave,
}: UseAssistantPanelOptions): {
  readonly state: PanelState;
  readonly session: AssistantSession | null;
  readonly dispatch: (event: PanelEvent) => void;
} {
  const enabled = isPanelEnabled(client, aiEnabled);
  const mode = client?.mode ?? 'live';
  const [state, setState] = useState(() => initialPanelState(enabled, mode));
  const stateRef = useRef(state);

  const dispatch = useCallback((event: PanelEvent) => {
    stateRef.current = panelReducer(stateRef.current, event);
    setState(stateRef.current);
  }, []);

  useEffect(() => {
    dispatch({ type: 'CONFIGURE', enabled, mode });
  }, [dispatch, enabled, mode]);

  const flushRef = useRef(flushPendingSave);
  useEffect(() => {
    flushRef.current = flushPendingSave;
  }, [flushPendingSave]);

  const session = useMemo(
    () =>
      client
        ? createAssistantSession({
            client,
            dispatch,
            getState: () => stateRef.current,
            flushPendingSave: () => flushRef.current?.() ?? Promise.resolve(),
          })
        : null,
    [client, dispatch],
  );

  // Closing the panel or navigating away cancels a running answer (§6.1).
  useEffect(() => () => session?.dispose(), [session]);

  return { state, session, dispatch };
}
