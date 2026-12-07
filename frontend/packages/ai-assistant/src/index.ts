// Public entry point of @cat/ai-assistant. Protocol types are DRAFTS of the unapproved AI
// contract proposal (docs/api-contracts/ai/ai-contract-proposal.md, revision 4).
// The demo client is a test fixture (src/test-support/demo) and is not exported (CR-A6-2(b)).
// Canvas types come from @cat/contracts (CR-A6-4).

export * from './protocol/schemas';
export * from './protocol/errors';
export type { CanvasDocumentView } from './protocol/canvas-view';

export { SseParser, type SseMessage } from './sse/sse-parser';
export {
  AiStreamDecoder,
  type AiStreamItem,
  type StreamDecoderOptions,
} from './sse/stream-decoder';

export {
  validatePostMessageRequest,
  validateCreateConversationRequest,
  type RequestCheck,
} from './validation/request-validation';
export {
  parseProposal,
  validateProposalAgainstDocument,
  type ProposalCheck,
  type ProposalIssue,
} from './validation/proposal-validation';

export {
  reviewProposal,
  buildApplyPlan,
  describeOperation,
  type ApplyPlan,
  type DocumentSnapshot,
  type OperationPreview,
  type ProposalCanvasPort,
  type ProposalReview,
} from './proposal/proposal-review';
// The port over the canvas engine (A6-T3): preview as a ghost, apply as one undo step.
export {
  createEngineProposalPort,
  ProposalCanvasError,
  PROPOSAL_UNDO_LABEL,
  type EngineProposalPortOptions,
  type OperationPreviewSurface,
  type RevisionSource,
} from './proposal/engine-port';

export type {
  AiAssistantClient,
  AiClientMode,
  AiHttpTransport,
  ListConversationsParams,
  RequestOptions,
} from './client/types';
export { createHttpAiClient, type HttpAiClientOptions } from './client/http-client';
export { createApiClientTransport, type RequestStream } from './client/api-client-transport';

export {
  panelReducer,
  initialPanelState,
  type PanelEvent,
  type PanelState,
  type PanelStatus,
} from './state/panel-machine';
export { createAssistantSession, type AssistantSession } from './state/assistant-session';

export {
  AssistantPanel,
  CopilotNotConfigured,
  type AssistantContext,
  type AssistantPanelProps,
} from './ui/AssistantPanel';
export { SafeMarkdown } from './ui/SafeMarkdown';

// The Copilot tab (A6-T2): the sidebar contribution and the host the shell provides.
export { copilotSidebarContribution } from './copilot-contribution';
export { CopilotTab } from './ui/CopilotTab';
export {
  CopilotHostContext,
  useCopilotHost,
  type CopilotCapabilities,
  type CopilotHost,
} from './ui/copilot-host';
export { ConversationHistory, type ConversationHistoryProps } from './ui/ConversationHistory';
export { aiQueryKeys, HISTORY_PAGE_SIZE } from './ui/conversation-queries';
