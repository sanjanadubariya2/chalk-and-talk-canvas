/**
 * DRAFT AI protocol schemas.
 *
 * Mirrors docs/api-contracts/ai/ai-contract-proposal.md (revision 3), which is a PROPOSAL awaiting
 * Architect approval. Section numbers in comments refer to that document. After approval, the
 * shared parts move to `@cat/contracts` through a `contract-change` PR.
 *
 * Request DTOs are strict (unknown fields rejected, as the server does, §3.4).
 * Response DTOs ignore unknown fields so that additive server changes do not break the client;
 * canvas elements inside proposals are strict because they become document content.
 */
import { z } from 'zod';
import { ElementSchema } from './canvas-draft';

export const LIMITS = {
  messageMaxChars: 4000,
  selectionMaxElements: 200,
  titleMaxChars: 200,
  coordinateMaxAbs: 1_000_000,
  deltaMaxChars: 4096,
  summaryMaxChars: 300,
  proposalMaxOperations: 200,
  proposalMaxBytes: 256 * 1024,
  clientIdleTimeoutMs: 45_000,
} as const;

// ---------------------------------------------------------------------------------------------
// §3.1 Enumerations
// ---------------------------------------------------------------------------------------------

export const AI_INTENTS = [
  'EXPLAIN',
  'WORKED_EXAMPLE',
  'PRACTICE_QUESTIONS',
  'LESSON_NOTES',
  'GENERAL',
  'SUMMARIZE',
  'WORKSHEET',
  'MIND_MAP',
  'TABLE',
] as const;
export const AiIntentSchema = z.enum(AI_INTENTS);
export type AiIntent = z.infer<typeof AiIntentSchema>;

/** §3.4 and §9.10: which intents accept `questionCount`, and the allowed range. */
export const QUESTION_COUNT_RANGE: Partial<Record<AiIntent, { min: number; max: number }>> = {
  PRACTICE_QUESTIONS: { min: 1, max: 10 },
  WORKSHEET: { min: 1, max: 20 },
};

/** §9.10: proposals allowed per reply, and the operation cap per proposal. */
export const INTENT_PROPOSAL_RULES: Record<
  AiIntent,
  { maxProposals: number; maxOperations: number }
> = {
  EXPLAIN: { maxProposals: 0, maxOperations: 0 },
  LESSON_NOTES: { maxProposals: 0, maxOperations: 0 },
  SUMMARIZE: { maxProposals: 0, maxOperations: 0 },
  WORKED_EXAMPLE: { maxProposals: 1, maxOperations: 40 },
  PRACTICE_QUESTIONS: { maxProposals: 1, maxOperations: 40 },
  WORKSHEET: { maxProposals: 1, maxOperations: 60 },
  MIND_MAP: { maxProposals: 1, maxOperations: 100 },
  TABLE: { maxProposals: 1, maxOperations: 80 },
  GENERAL: { maxProposals: 1, maxOperations: 40 },
};

export const AiMessageRoleSchema = z.enum(['USER', 'ASSISTANT']);
export const AiMessageStatusSchema = z.enum(['COMPLETE', 'STREAMING', 'FAILED', 'CANCELLED']);
export const AiFinishReasonSchema = z.enum(['END_TURN', 'MAX_TOKENS']);
export type AiFinishReason = z.infer<typeof AiFinishReasonSchema>;
export const AiStreamErrorCodeSchema = z.enum([
  'AI_PROVIDER_UNAVAILABLE',
  'AI_TIMEOUT',
  'AI_CONTENT_BLOCKED',
  'AI_OUTPUT_INVALID',
  'INTERNAL_ERROR',
]);
export type AiStreamErrorCode = z.infer<typeof AiStreamErrorCodeSchema>;

// ---------------------------------------------------------------------------------------------
// §3.2 Context and §3.4 requests (strict)
// ---------------------------------------------------------------------------------------------

const uuid = z.uuid();
const coordinate = z.number().min(-LIMITS.coordinateMaxAbs).max(LIMITS.coordinateMaxAbs);

export const AiContextSchema = z.strictObject({
  boardId: uuid,
  pageId: uuid,
  selectedElementIds: z
    .array(uuid)
    .max(LIMITS.selectionMaxElements)
    .refine((ids) => new Set(ids).size === ids.length, 'selected element IDs must be unique'),
  lessonId: uuid.nullable(),
});
export type AiContext = z.infer<typeof AiContextSchema>;

export const AiMessageOptionsSchema = z.strictObject({
  placement: z.strictObject({ x: coordinate, y: coordinate }).optional(),
  questionCount: z.int().optional(),
});
export type AiMessageOptions = z.infer<typeof AiMessageOptionsSchema>;

export const PostAiMessageRequestSchema = z
  .strictObject({
    text: z.string(),
    intent: AiIntentSchema,
    context: AiContextSchema,
    options: AiMessageOptionsSchema.optional(),
  })
  .superRefine((req, ctx) => {
    const trimmed = req.text.trim().length;
    if (trimmed === 0) {
      ctx.addIssue({ code: 'custom', path: ['text'], message: 'Type a message first.' });
    } else if (trimmed > LIMITS.messageMaxChars) {
      ctx.addIssue({
        code: 'custom',
        path: ['text'],
        message: 'Messages can be at most 4,000 characters.',
      });
    }
    const count = req.options?.questionCount;
    if (count !== undefined) {
      const range = QUESTION_COUNT_RANGE[req.intent];
      if (!range) {
        ctx.addIssue({
          code: 'custom',
          path: ['options', 'questionCount'],
          message: 'A question count can only be set for practice questions or worksheets.',
        });
      } else if (count < range.min || count > range.max) {
        ctx.addIssue({
          code: 'custom',
          path: ['options', 'questionCount'],
          message: `Choose between ${range.min} and ${range.max} questions.`,
        });
      }
    }
  });
export type PostAiMessageRequest = z.infer<typeof PostAiMessageRequestSchema>;

export const CreateAiConversationRequestSchema = z.strictObject({
  boardId: uuid,
  lessonId: uuid.nullable().optional(),
  title: z
    .string()
    .refine((t) => {
      const n = t.trim().length;
      return n >= 1 && n <= LIMITS.titleMaxChars;
    }, 'Titles must be 1 to 200 characters.')
    .optional(),
});
export type CreateAiConversationRequest = z.infer<typeof CreateAiConversationRequestSchema>;

// ---------------------------------------------------------------------------------------------
// §7.1 CanvasProposal (structural envelope; semantic rules live in validation/proposal.ts)
// ---------------------------------------------------------------------------------------------

export const ProposalOperationSchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('insert'), element: ElementSchema }),
  z.strictObject({ op: z.literal('update'), id: uuid, patch: z.record(z.string(), z.unknown()) }),
  z.strictObject({ op: z.literal('delete'), id: uuid }),
]);
export type ProposalOperation = z.infer<typeof ProposalOperationSchema>;

export const CanvasProposalSchema = z.object({
  id: uuid,
  summary: z.string().min(1).max(LIMITS.summaryMaxChars),
  boardId: uuid,
  pageId: uuid,
  baseRevision: z.int().min(0),
  operations: z.array(ProposalOperationSchema).min(1).max(LIMITS.proposalMaxOperations),
});
export type CanvasProposal = z.infer<typeof CanvasProposalSchema>;

// ---------------------------------------------------------------------------------------------
// §3.3 Responses (unknown fields ignored)
// ---------------------------------------------------------------------------------------------

const isoTimestamp = z.iso.datetime({ offset: true });

export const AiUsageSchema = z.object({
  inputTokens: z.int().min(0),
  outputTokens: z.int().min(0),
});
export type AiUsage = z.infer<typeof AiUsageSchema>;

export const AiQuotaSchema = z.object({
  dailyTokenLimit: z.int().min(0),
  dailyTokensUsed: z.int().min(0),
  resetsAt: isoTimestamp,
});
export type AiQuota = z.infer<typeof AiQuotaSchema>;

/**
 * Stored content blocks. A stored proposal is validated as a proposal later (on display), so
 * an invalid stored proposal hides that block instead of failing the whole conversation.
 */
export const AiContentBlockSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('proposal'), proposal: z.unknown() }),
]);
export type AiContentBlock = z.infer<typeof AiContentBlockSchema>;

export const AiMessageSchema = z.object({
  id: uuid,
  role: AiMessageRoleSchema,
  status: AiMessageStatusSchema,
  intent: AiIntentSchema.nullable(),
  context: AiContextSchema.nullable(),
  content: z.array(AiContentBlockSchema),
  usage: AiUsageSchema.nullable(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  createdAt: isoTimestamp,
});
export type AiMessage = z.infer<typeof AiMessageSchema>;

export const AiConversationSummarySchema = z.object({
  id: uuid,
  title: z.string().min(1).max(LIMITS.titleMaxChars),
  boardId: uuid.nullable(),
  lessonId: uuid.nullable(),
  messageCount: z.int().min(0),
  createdAt: isoTimestamp,
  updatedAt: isoTimestamp,
});
export type AiConversationSummary = z.infer<typeof AiConversationSummarySchema>;

export const AiConversationSchema = AiConversationSummarySchema.extend({
  messages: z.array(AiMessageSchema).max(100),
});
export type AiConversation = z.infer<typeof AiConversationSchema>;

export const AiConversationPageSchema = z.object({
  items: z.array(AiConversationSummarySchema),
  page: z.int().min(0),
  size: z.int().min(1).max(100),
  totalItems: z.int().min(0),
});
export type AiConversationPage = z.infer<typeof AiConversationPageSchema>;

// ---------------------------------------------------------------------------------------------
// §5.4 Stream events
// ---------------------------------------------------------------------------------------------

const blockIndex = z.int().min(0);

export const DeltaEventSchema = z.object({
  messageId: uuid,
  blockIndex,
  text: z.string().min(1).max(LIMITS.deltaMaxChars),
});
export type DeltaEvent = z.infer<typeof DeltaEventSchema>;

/** The proposal itself is validated separately: an invalid proposal is PROPOSAL_INVALID, not a protocol error (§5.6). */
export const ProposalEventSchema = z.object({
  messageId: uuid,
  blockIndex,
  proposal: z.unknown(),
});

export const DoneEventSchema = z.object({
  messageId: uuid,
  userMessageId: uuid,
  status: z.literal('COMPLETE'),
  finishReason: AiFinishReasonSchema,
  usage: AiUsageSchema,
  contextRevision: z.int().min(0),
  proposalsRejected: z.int().min(0),
  quota: AiQuotaSchema,
});
export type DoneEvent = z.infer<typeof DoneEventSchema>;

export const ErrorEventSchema = z.object({
  messageId: uuid,
  userMessageId: uuid,
  code: AiStreamErrorCodeSchema,
  message: z.string().min(1),
  retryable: z.boolean(),
  usage: AiUsageSchema.nullable(),
  requestId: z.string().min(1),
});
export type ErrorEvent = z.infer<typeof ErrorEventSchema>;

// ---------------------------------------------------------------------------------------------
// §10.1 Problem details (RFC 9457) with the CC-2 extension members
// ---------------------------------------------------------------------------------------------

export const ProblemDetailSchema = z.object({
  type: z.string().optional(),
  title: z.string().optional(),
  status: z.int(),
  detail: z.string().optional(),
  instance: z.string().optional(),
  code: z.string().optional(),
  errors: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
  requestId: z.string().optional(),
  limit: z.string().optional(),
  retryAfterSeconds: z.number().min(0).optional(),
  resetsAt: isoTimestamp.optional(),
  reason: z.string().optional(),
});
export type ProblemDetail = z.infer<typeof ProblemDetailSchema>;
