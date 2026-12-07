/**
 * What the shell gives the Copilot tab (A6-T2). The sidebar slot renders a component with no
 * props (`SidebarSlotContribution`, ADR-023), so the shell passes the board's data through this
 * context instead. The shell owns every value here: server capabilities, the HTTP client, the open
 * board and, after A6-T3, the canvas port. This package never fetches capabilities itself.
 */
import { createContext, useContext } from 'react';
import type { AiAssistantClient } from '../client/types';
import type { ProposalCanvasPort } from '../proposal/proposal-review';
import type { AssistantContext } from './AssistantPanel';

/** `capabilities.features.ai` and whether it is known yet. */
export interface CopilotCapabilities {
  readonly status: 'loading' | 'ready' | 'error';
  /** Only meaningful when `status` is `ready`; treated as `false` otherwise. */
  readonly aiEnabled: boolean;
}

export interface CopilotHost {
  readonly capabilities: CopilotCapabilities;
  /** The live client over `@cat/api-client` (CR-A6-1). `null` until the shell can build one. */
  readonly client: AiAssistantClient | null;
  /** The open board, page, selection and lesson. `null` while no board is open. */
  readonly context: AssistantContext | null;
  readonly canvasPort?: ProposalCanvasPort;
  readonly flushPendingSave?: () => Promise<void>;
  readonly getPlacement?: () => { x: number; y: number } | undefined;
}

export const CopilotHostContext = createContext<CopilotHost | null>(null);

/** The host, or `null` when the shell has not connected the Copilot. */
export function useCopilotHost(): CopilotHost | null {
  return useContext(CopilotHostContext);
}
