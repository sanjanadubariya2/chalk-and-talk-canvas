# AI Integration Contract: v1 proposal

Status: **Approved, revision 4 (AR-T10, Lead Architect, 2026-12-07); revision 5 folds in the approved clarifications of `initial-api-contracts.md` §8 (2026-12-07).** This document is the binding AI contract that `initial-api-contracts.md` §8 refers to. Approval checks: amendments R1 to R8 are applied; Agent 3 answered all 14 questions in §15 with no blockers; the contract names no provider (CR-AR-4). Approval of the contract does **not** choose a provider: ADR-009 stays open, and `capabilities.features.ai` stays `false` until the product owner chooses a provider, an operator supplies `AI_PROVIDER`, `AI_MODEL` and `AI_API_KEY` through the environment, and the §2.2 enablement gates are met. Revision 2 was reviewed with "changes requested" (`docs/agent-tasks/change-requests.md`, 2026-11-22). Later changes need a `contract-change` PR.
Author: Agent 6 · Backend implementer: Agent 3 (A3-T7) · Frontend consumer: `@cat/ai-assistant` (A6-T0, A6-T2, A6-T3)
Companion documents: [`provider-comparison.md`](./provider-comparison.md) (A6-T5, the provider-independent comparison that feeds ADR-009) and [`provider-recommendation.md`](./provider-recommendation.md) (configuration, cost model, privacy, prompt injection, evaluation; its §8 recommendation is superseded by CR-AR-4 and is one input to A6-T5)
Last updated: 2026-12-07 (revision 5)

**Revision 5 (2026-12-07).** Folds in the clarifications that the Lead Architect approved in `initial-api-contracts.md` §8 after the A3-T7 reviews (#116 and #121). They refine revision 4 and change no endpoint, DTO, event shape or fixture. Where this document and API §8 differ, API §8 wins.
- From the #113 review (#116): a deleted board returns `409 BOARD_UNAVAILABLE` before the "different board" `400` (§2.3, §10.1); `415` only for a `Content-Type` other than `application/json`, so a body that does not parse is `400 VALIDATION_FAILED` (§2.3, §10.1); an unknown `intent` is a field error on `intent` (§3.4, §10.1); integer fields are strict (§3.4, §10.1); an explicit title is kept (§3.4).
- From the #124 review (#121): the table title width is `max(table width, 200)` (§7.3 rule 7, §9.9); `done.proposalsRejected` is a count and can exceed 1, and the panel tells the teacher when a board suggestion could not be used (§5.4, §9.2, §9.10); index keys are advisory and the server ignores invalid keys on the page (§7.3 rule 3, §7.5); text colour is chosen by WCAG contrast instead of a 0.5 luminance threshold (§7.3 rule 6); empty text makes a proposal invalid, empty table cells stay allowed (§7.3 rule 8, §9.9); a reply that stops at the token limit with no text and no valid proposal ends with `AI_OUTPUT_INVALID` (§7.3 rule 9, §9.10, §10.2).

**Revision 4 (2026-11-22), still a proposal.** Applies only decisions recorded in `docs/agent-tasks/change-requests.md`; it adds no new amendment and changes no DTO, event or fixture.
- CR-A6-6: `GET /ai/conversations` (summaries only) is exempt from the feature gate, like `DELETE`, so teachers can find and delete conversations while AI is off (§2.2, §2.3, §4.2, §16).
- CR-A6-7: deleting a conversation keeps its `ai_usage_daily` rows, which hold no content (§4.5, §11.1, §12.2).
- CR-AR-4 (ADR-009, provider independence): the contract names no provider or model; `AI_PROVIDER` is an adapter identifier chosen by the operator (§2.2, §13).
- CR-A6-8 is a backend test requirement for A3-T7. It is recorded in §14 and does not change the contract text.

**Revision 3 (2026-11-22), still a proposal.** Applies only decisions already recorded in `docs/agent-tasks/change-requests.md`; it adds no new amendment.
- R1 at most one proposal block per message (§7.1); R2 and CC-4 `DELETE` endpoint, exempt from the feature gate (§2.2, §2.3, §4.5); R3 quota overshoot bound (§11.1); R4 lessons of a soft-deleted course are not found (§8.2, §12.3); R5 when a reply may have no proposal (§9.10); R6 and CR-A3-1 `CSRF_INVALID` (§10.1); R7 canvas invariant 2 in the engine transaction (§7.5); R8 endpoint list and decisions (§1, §14).
- Agent 3's §15 answers: Q2 context capture across threads (§6.4), Q1 proxy gate (§6.1, §2.2), Q6 and CC-6 (d) concurrency enforcement (§6.3, §11.3), Q11 synchronous `BoardDeleted` listener (§12.3), Q12 and CR-A3-2 problem `type` slugs (§10.1); §15 now records every answer.
- CC-6 (a) to (f) database amendments (§12.2) and CC-2's global definition of the problem extension members (§10.1).
- New fixture `problem.conflict.delete-streaming` (§4.5).

**Revision 2 (2026-11-21).** Adds four intents requested for the initial assistant: `SUMMARIZE` (§9.6), `WORKSHEET` (§9.7), `MIND_MAP` (§9.8) and `TABLE` (§9.9). Mind maps and tables use only the existing AI allow-list (`text`, `shape`, `line`), so the canvas schema is unchanged. Changed sections: §3.1, §3.4, §7.5 (rule 8), §8.4, §9 (§9.6–§9.10), §12.2, §14 (CC-10), §16, §17, plus new fixtures. Nothing else changed from revision 1. The frontend mirrors this revision as **draft** types in `@cat/ai-assistant` (A6-T0).

Every JSON block in this document that is preceded by a `fixture:` comment is a contract test fixture. A6-T0 uses them for parser and schema tests. Agent 3 may use them for controller and serialisation tests. Fixtures marked `invalid` must be **rejected**.

---

## 1. Scope and compliance with §8

This proposal defines the `/api/v1/ai/**` endpoints, their DTOs, the streaming protocol, the `CanvasProposal` format, how the server builds model context, the initial use cases, failure modes, and rate limits and quotas.

| §8 constraint | Where it is satisfied |
|---|---|
| Endpoint shape `POST /ai/conversations`, `GET /ai/conversations`, `GET /ai/conversations/{id}`, `POST /ai/conversations/{id}/messages` | §4.1 to §4.4. Revision 3 adds a fifth endpoint, `DELETE /ai/conversations/{id}` (§4.5), approved as CC-4, which amends the §8 shape. No other endpoints. |
| Message responses stream as `text/event-stream` with `delta`, `proposal`, `done`, `error` | §5 |
| Explicit, user-visible context: board ID, page ID, optional selected element IDs, optional lesson ID | §3.2 (`AiContext`), §8 |
| The server fetches context and never trusts client-sent document content | §8.1. The request carries IDs only; it has no field for document content. |
| `CanvasProposal { id, summary, operations }` in canvas v1 types; Zod validation; applied only on user accept | §7. Three additive fields are proposed in §14 CC-3. |
| `503 FEATURE_DISABLED` on every endpoint when AI is disabled; `capabilities.features.ai = false` | §2.2, §10. Two approved exemptions let teachers find and remove stored data while AI is off: `DELETE /ai/conversations/{id}` (CC-4) and `GET /ai/conversations` (revision 4, CR-A6-6). |
| Per-user rate limits and daily token quotas, `429 RATE_LIMITED` | §11 |

Out of scope for v1: vision (images and PDF pixels are never sent), model-written content saved directly into lessons, multi-user conversations and resumable streams. Conversation deletion was added in revision 3 (CC-4, §4.5).

## 2. Conventions

### 2.1 Inherited

All conventions in `initial-api-contracts.md` §1 apply: base path `/api/v1`, `camelCase`, ISO-8601 UTC timestamps, UUID IDs, session cookie authentication, CSRF header on `POST`, owner-only access with `404` for resources the caller does not own, RFC 9457 `application/problem+json` errors with a stable `code` and a `requestId`, and the standard pagination shape.

The streaming endpoint is a `POST`, so the client cannot use the browser `EventSource` API. It uses `fetch` with a streamed response body, sends `X-XSRF-TOKEN` like every other `POST`, and sends `Accept: text/event-stream`. `@cat/api-client` owns the fetch call (module-boundaries §2); see A6-T2.

### 2.2 Feature gating

`capabilities.features.ai` is `true` only when the server has a supported `AI_PROVIDER`, a non-empty `AI_MODEL` and the provider credentials (`AI_API_KEY`). See `provider-recommendation.md` §2. The contract is provider-independent (ADR-009, CR-AR-4): no endpoint, DTO, event or default depends on which provider is configured. When `features.ai` is `false`, every `/api/v1/ai/**` endpoint returns `503 FEATURE_DISABLED`, with two exceptions, so that teachers can always find and remove what they sent:

- `DELETE /ai/conversations/{id}` (§4.5, CC-4 (a)).
- `GET /ai/conversations` (§4.2, revision 4, CR-A6-6). It returns conversation **summaries only** (title, board and lesson IDs, message count, timestamps), never message content.

`GET /ai/conversations/{id}` and the `POST` endpoints stay gated, so message content is not viewable while AI is disabled. This is intentional: the module is off, not half-on, but finding and deleting data is never blocked.

**Enablement gates (approved).** `features.ai` must not be `true` in any shared environment until (1) `DELETE /ai/conversations/{id}` is implemented (CC-4 (c)), and (2) disconnect detection and provider cancellation (§6.1) are verified behind the production reverse proxy (§15 Q1). CC-8 is the fallback if (2) fails.

The value is read at startup. Changing configuration requires a restart in v1.

### 2.3 Order of checks

For every endpoint the server evaluates the following in order and returns the first failure. This makes responses deterministic and testable.

1. Authentication: `401 UNAUTHENTICATED`.
2. CSRF (state-changing requests): `403`, the existing Spring Security behaviour.
3. Feature gate: `503 FEATURE_DISABLED` (skipped for `DELETE /ai/conversations/{id}` and `GET /ai/conversations`, §2.2).
4. Media type and size: `415 UNSUPPORTED_MEDIA_TYPE` (the `Content-Type` is not `application/json`), `413 PAYLOAD_TOO_LARGE` (request bodies over 64 KiB).
5. DTO validation: `400 VALIDATION_FAILED`. This includes a body sent as `application/json` that does not parse (revision 5).
6. Ownership and existence: `404 NOT_FOUND`.
7. Context validation against the stored document (page and selection): `400 VALIDATION_FAILED`.
8. State conflicts: `409 CONFLICT`. Exception (revision 5): when the conversation's board has been deleted, `POST /ai/conversations/{id}/messages` returns `409 BOARD_UNAVAILABLE` before the "different board" `400` of step 7. The conversation stays readable and deletable.
9. Rate limits and quotas: `429 RATE_LIMITED`.

Only requests that pass all nine checks count toward rate limits (§11).

## 3. Types

TypeScript notation, as elsewhere in the API contract. `string` IDs are UUIDs. Canvas types (`Element`, `RichText` and so on) are the canvas schema v1 types from `canvas-document-schema.md`.

### 3.1 Enumerations

```ts
type AiIntent =
  | 'EXPLAIN'             // explain a concept (§9.1)
  | 'WORKED_EXAMPLE'      // generate a worked example onto the canvas (§9.2)
  | 'PRACTICE_QUESTIONS'  // create practice questions (§9.3)
  | 'LESSON_NOTES'        // summarise a board into lesson notes (§9.4)
  | 'GENERAL'             // free-form follow-up in a conversation (§9.5)
  | 'SUMMARIZE'           // summarise selected text, a page, or pasted text (§9.6; revision 2)
  | 'WORKSHEET'           // a structured worksheet with a separate answer key (§9.7; revision 2)
  | 'MIND_MAP'            // a mind map from text, placed on the canvas (§9.8; revision 2)
  | 'TABLE';              // a table from text, placed on the canvas (§9.9; revision 2)

type AiMessageRole = 'USER' | 'ASSISTANT';
type AiMessageStatus = 'COMPLETE' | 'STREAMING' | 'FAILED' | 'CANCELLED';
type AiFinishReason = 'END_TURN' | 'MAX_TOKENS';
```

### 3.2 Context

```ts
// What the user sees in the composer's context chip. IDs only; never content.
type AiContext = {
  boardId: string;               // must equal the conversation's boardId
  pageId: string;                // must be a page of that board's current document
  selectedElementIds: string[];  // 0..200 unique IDs, all on pageId; [] when nothing is selected
  lessonId: string | null;       // an owned lesson, or null
};
```

### 3.3 Conversations and messages

```ts
type AiConversationSummary = {
  id: string;
  title: string;                 // 1..200 characters
  boardId: string | null;        // null after the board is deleted (§12.3)
  lessonId: string | null;       // null after the lesson is deleted
  messageCount: number;
  createdAt: string;
  updatedAt: string;             // time of the last message
};

type AiConversation = AiConversationSummary & {
  messages: AiMessage[];         // oldest first; at most 100 (§11.4)
};

type AiMessage = {
  id: string;
  role: AiMessageRole;
  status: AiMessageStatus;       // USER messages are always COMPLETE
  intent: AiIntent | null;       // USER: the intent sent; ASSISTANT: null
  context: AiContext | null;     // USER: the context sent; ASSISTANT: null
  content: AiContentBlock[];     // see below
  usage: AiUsage | null;         // ASSISTANT only, once finished; USER: null
  error: { code: string; message: string } | null; // ASSISTANT with status FAILED, else null
  createdAt: string;
};

type AiContentBlock =
  | { type: 'text'; text: string }                    // Markdown (CommonMark), untrusted; see §7.6
  | { type: 'proposal'; proposal: CanvasProposal };   // §7

type AiUsage = { inputTokens: number; outputTokens: number };

type AiQuota = {
  dailyTokenLimit: number;
  dailyTokensUsed: number;       // includes this request
  resetsAt: string;              // next 00:00:00Z
};
```

A USER message's `content` is exactly one `text` block containing the user's text, which is plain text and is shown as plain text, not Markdown.

An ASSISTANT message's `content` is an ordered list of blocks. `content[k]` corresponds to `blockIndex = k` in the stream (§5.4). While `status` is `STREAMING`, `content` may be empty or partial. The server is not required to persist partial content until the stream ends.

### 3.4 Request DTOs

```ts
type CreateAiConversationRequest = {
  boardId: string;               // required; an owned, non-deleted board
  lessonId?: string | null;      // optional default lesson for the composer
  title?: string;                // optional, 1..200 after trimming
};

type PostAiMessageRequest = {
  text: string;                  // 1..4000 characters after trimming
  intent: AiIntent;
  context: AiContext;
  options?: AiMessageOptions;
};

type AiMessageOptions = {
  // World coordinates for the top-left of inserted content. The client computes it
  // from the viewport and engine geometry. It is a layout hint, not context.
  placement?: { x: number; y: number };   // finite, |x|,|y| <= 1_000_000
  questionCount?: number;                 // PRACTICE_QUESTIONS: integer 1..10, default 5
                                          // WORKSHEET: integer 1..20, default 10
};
```

Unknown fields in request bodies are rejected with `400 VALIDATION_FAILED`, so that a client cannot believe it sent something the server ignored. `questionCount` with any intent other than `PRACTICE_QUESTIONS` or `WORKSHEET`, or outside that intent's range, is also a `400`. Integer fields such as `questionCount` are strict: a fraction or a number sent as a string is a `400` (revision 5). An `intent` value outside the enum is a `400` with `errors[]` containing `{ field: "intent" }`, so the client can show a field message (revision 5).

If no `title` is given, and only then, the server sets the title to the first 80 characters of the first user message, trimmed to a word boundary, or `"New conversation"` until there is one. Titles are never model-generated in v1. An explicit title is kept as sent (revision 5).

## 4. Endpoints

### 4.1 `POST /api/v1/ai/conversations`

Creates an empty conversation bound to one board.

| Result | Status |
|---|---|
| Created | `201` with `AiConversation` (empty `messages`) and `Location: /api/v1/ai/conversations/{id}` |
| `boardId` or `lessonId` missing, deleted or not owned | `404 NOT_FOUND` |
| Invalid body | `400 VALIDATION_FAILED` |
| More than 30 conversations created in the last hour | `429 RATE_LIMITED` with `limit: "CONVERSATIONS_PER_HOUR"` |

<!-- fixture: create-conversation.request -->
```json
{
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "lessonId": "0193a0b3-4c2d-7e10-8b1a-6c0d2e3f4a01",
  "title": "Adding fractions"
}
```

<!-- fixture: create-conversation.response -->
```json
{
  "id": "0193a0c0-5a00-7c00-8a00-000000000001",
  "title": "Adding fractions",
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "lessonId": "0193a0b3-4c2d-7e10-8b1a-6c0d2e3f4a01",
  "messageCount": 0,
  "createdAt": "2026-11-21T10:10:00Z",
  "updatedAt": "2026-11-21T10:10:00Z",
  "messages": []
}
```

### 4.2 `GET /api/v1/ai/conversations?page&size&boardId`

Lists the caller's conversations, newest `updatedAt` first. It returns summaries only, never message content, and is exempt from the feature gate (§2.2, revision 4, CR-A6-6). `boardId` is an optional filter. Pagination follows §1 (size at most 100). An unknown or unowned `boardId` filter returns an empty page, not `404`, so the filter cannot be used to probe for boards.

<!-- fixture: list-conversations.response -->
```json
{
  "items": [
    {
      "id": "0193a0c0-5a00-7c00-8a00-000000000001",
      "title": "Adding fractions",
      "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
      "lessonId": "0193a0b3-4c2d-7e10-8b1a-6c0d2e3f4a01",
      "messageCount": 2,
      "createdAt": "2026-11-21T10:10:00Z",
      "updatedAt": "2026-11-21T10:11:09Z"
    },
    {
      "id": "0193a0c0-5a00-7c00-8a00-000000000002",
      "title": "Explain equivalent fractions",
      "boardId": null,
      "lessonId": null,
      "messageCount": 4,
      "createdAt": "2026-11-20T14:00:00Z",
      "updatedAt": "2026-11-20T14:06:30Z"
    }
  ],
  "page": 0,
  "size": 20,
  "totalItems": 2
}
```

### 4.3 `GET /api/v1/ai/conversations/{id}`

Returns `AiConversation` with all messages (at most 100, §11.4), or `404 NOT_FOUND`.

<!-- fixture: get-conversation.response -->
```json
{
  "id": "0193a0c0-5a00-7c00-8a00-000000000001",
  "title": "Adding fractions",
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "lessonId": "0193a0b3-4c2d-7e10-8b1a-6c0d2e3f4a01",
  "messageCount": 2,
  "createdAt": "2026-11-21T10:10:00Z",
  "updatedAt": "2026-11-21T10:11:09Z",
  "messages": [
    {
      "id": "0193a0c0-5a00-7c00-8a00-000000000010",
      "role": "USER",
      "status": "COMPLETE",
      "intent": "WORKED_EXAMPLE",
      "context": {
        "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "selectedElementIds": ["0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e11"],
        "lessonId": "0193a0b3-4c2d-7e10-8b1a-6c0d2e3f4a01"
      },
      "content": [{ "type": "text", "text": "Show a worked example for the selected sum." }],
      "usage": null,
      "error": null,
      "createdAt": "2026-11-21T10:11:00Z"
    },
    {
      "id": "0193a0c0-5a00-7c00-8a00-000000000011",
      "role": "ASSISTANT",
      "status": "COMPLETE",
      "intent": null,
      "context": null,
      "content": [
        { "type": "text", "text": "Here is a worked example for **3/4 + 1/8**. The steps are ready to place on the board." },
        {
          "type": "proposal",
          "proposal": {
            "id": "0193a0c0-5a00-7c00-8a00-000000000101",
            "summary": "Worked example: 3/4 + 1/8 in three steps",
            "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
            "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
            "baseRevision": 37,
            "operations": [
              {
                "op": "insert",
                "element": {
                  "id": "0193a0c0-5a00-7c00-8a00-000000000201",
                  "type": "text",
                  "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
                  "index": "a2", "x": 640, "y": 80, "rotation": 0, "opacity": 1, "locked": false,
                  "text": { "paragraphs": [{ "runs": [{ "text": "Worked example: 3/4 + 1/8", "bold": true }] }] },
                  "width": 520, "fontFamily": "sans", "fontSize": 32, "color": "#FFFFFF", "align": "left"
                }
              }
            ]
          }
        }
      ],
      "usage": { "inputTokens": 3120, "outputTokens": 412 },
      "error": null,
      "createdAt": "2026-11-21T10:11:01Z"
    }
  ]
}
```

(The proposal in this fixture is shortened to one operation. §7.7 has the full proposal.)

### 4.4 `POST /api/v1/ai/conversations/{id}/messages`

Sends a user message and streams the assistant's reply.

**Before the stream starts**, the server performs every check in §2.3. Any failure is an ordinary `application/problem+json` response with the status in §10. No user message is stored.

**When all checks pass**, the server:

1. stores the USER message (status `COMPLETE`) and an ASSISTANT message (status `STREAMING`) in one transaction;
2. commits the response headers: `200`, `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`;
3. writes an opening comment (`: open`) and flushes, so proxies and the client see the stream start immediately;
4. assembles context (§8), calls the provider and streams events (§5).

After step 2, every failure, including provider failures, is reported as an `error` event in the stream, never as an HTTP status. The client must therefore check `Content-Type` before parsing: `application/problem+json` means a pre-stream error; `text/event-stream` means a stream.

<!-- fixture: post-message.request.worked-example -->
```json
{
  "text": "Show a worked example for the selected sum.",
  "intent": "WORKED_EXAMPLE",
  "context": {
    "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
    "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
    "selectedElementIds": ["0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e11"],
    "lessonId": "0193a0b3-4c2d-7e10-8b1a-6c0d2e3f4a01"
  },
  "options": { "placement": { "x": 640, "y": 80 } }
}
```

<!-- fixture: post-message.request.explain -->
```json
{
  "text": "Explain why we need a common denominator, for 11-year-olds.",
  "intent": "EXPLAIN",
  "context": {
    "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
    "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
    "selectedElementIds": [],
    "lessonId": null
  }
}
```

<!-- fixture: post-message.request.practice-questions -->
```json
{
  "text": "Five practice questions on adding fractions with different denominators.",
  "intent": "PRACTICE_QUESTIONS",
  "context": {
    "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
    "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
    "selectedElementIds": [],
    "lessonId": "0193a0b3-4c2d-7e10-8b1a-6c0d2e3f4a01"
  },
  "options": { "placement": { "x": 0, "y": 600 }, "questionCount": 5 }
}
```

<!-- fixture: post-message.request.lesson-notes -->
```json
{
  "text": "Summarise this board into lesson notes.",
  "intent": "LESSON_NOTES",
  "context": {
    "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
    "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
    "selectedElementIds": [],
    "lessonId": "0193a0b3-4c2d-7e10-8b1a-6c0d2e3f4a01"
  }
}
```

<!-- fixture: post-message.request.general -->
```json
{
  "text": "Can you make step 2 simpler?",
  "intent": "GENERAL",
  "context": {
    "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
    "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
    "selectedElementIds": [],
    "lessonId": null
  }
}
```

**Client rule (flush before send).** The server reads the **saved** document. Before sending, the client asks the engine's persistence adapter to flush any pending autosave and waits for it, so that the selection and page the user sees exist on the server. If the flush fails, the client does not send and shows the save error.

### 4.5 `DELETE /api/v1/ai/conversations/{id}` (revision 3, CC-4)

Hard-deletes the conversation and all its messages. It requires CSRF like every state-changing request. It is exempt from the feature gate (§2.2).

The user's `ai_usage_daily` rows are **kept** (revision 4, CR-A6-7). They hold only token counts per user and day, with no content. Keeping them stops a user from resetting the daily quota (§11.1) by deleting conversations. The retention purge below keeps them too.

| Result | Status |
|---|---|
| Deleted | `204`, no body |
| Not found or not owned | `404 NOT_FOUND` |
| A reply is streaming in this conversation | `409 CONFLICT` with `reason: "STREAM_IN_PROGRESS"` (CC-4 (b)). The client stops the stream first, then deletes. |

Retention (optional, CC-4): when `AI_CONVERSATION_RETENTION_DAYS` is set, a scheduled purge hard-deletes conversations whose `updatedAt` is older than that many days. Unset (the default) means no purge.

<!-- fixture: problem.conflict.delete-streaming -->
```json
{
  "type": "https://chalkandtalk.app/problems/conflict",
  "title": "Conflict",
  "status": 409,
  "detail": "A reply is streaming in this conversation",
  "instance": "/api/v1/ai/conversations/0193a0c0-5a00-7c00-8a00-000000000001",
  "code": "CONFLICT",
  "reason": "STREAM_IN_PROGRESS",
  "requestId": "5e4d3c2b-1a09-4f8e-9d7c-6b5a4f3e2d1c"
}
```

## 5. Streaming protocol

### 5.1 Framing

The stream follows the WHATWG Server-Sent Events format, with these restrictions on what the **server emits**:

- Each event is `id:` then `event:` then a single `data:` line, followed by a blank line. Lines end with `\n`.
- `data` is one line of compact JSON (no raw newlines; newlines inside strings are escaped as `\n` by the JSON encoder).
- `id` is a decimal integer that starts at `1` and increases by 1 for each event in this stream. Comments have no `id`.
- `event` is one of `delta`, `proposal`, `done`, `error`.
- The server never sends `retry:`.
- Comments (lines starting with `:`) are sent as `: open` once at the start and `: keep-alive` as a heartbeat (§5.3).

The **client parser** must nevertheless accept everything the SSE specification allows: chunk boundaries anywhere (including inside a UTF-8 sequence and between `\r` and `\n`), `\r\n` and `\r` line endings, multiple `data:` lines joined with `\n`, an optional single space after the colon, comments, and fields it does not know. Events with an unknown `event` name are ignored (forward compatibility). An event with a known name whose `data` fails the schema is a protocol error (§5.6).

`Last-Event-ID` is not supported. There is no resume in v1: a broken stream is a failed stream (§6).

### 5.2 Ordering and terminal events

```
stream   := ": open" (delta | proposal | comment)* terminal
terminal := done | error
```

1. Zero or more `delta` and `proposal` events, in generation order.
2. Exactly **one** terminal event, `done` or `error`, as the last event. The server then closes the response.
3. Nothing follows a terminal event. A client that receives data after a terminal event ignores it.
4. If the connection ends without a terminal event, the client treats it as the client-side error `STREAM_INTERRUPTED` (§5.6).

**Blocks.** Every `delta` and `proposal` carries a `blockIndex`. Block indexes start at `0` and never decrease. A `delta` appends `text` to the text block at `blockIndex`, creating the block on its first delta. A `proposal` is the whole proposal block at `blockIndex`; there is exactly one `proposal` event per proposal block. When an event has a higher `blockIndex`, all lower blocks are complete. Concatenating the events this way reproduces exactly the `content` array that `GET /ai/conversations/{id}` returns after the stream ends.

### 5.3 Heartbeat

When no event has been written for 15 seconds, the server writes `: keep-alive\n\n`. Heartbeats keep proxies from closing idle connections and make the server notice a disconnected client within one interval (§6.1). The client resets an idle timer on every byte received. If nothing (event or comment) arrives for 45 seconds, the client aborts and reports `STREAM_INTERRUPTED`.

### 5.4 Event schemas

```ts
type DeltaEvent = {               // event: delta
  messageId: string;              // the ASSISTANT message ID
  blockIndex: number;             // integer >= 0
  text: string;                   // non-empty Markdown fragment, at most 4096 characters
};

type ProposalEvent = {            // event: proposal
  messageId: string;
  blockIndex: number;
  proposal: CanvasProposal;       // §7; already validated by the server
};

type DoneEvent = {                // event: done (terminal)
  messageId: string;
  userMessageId: string;
  status: 'COMPLETE';
  finishReason: AiFinishReason;   // MAX_TOKENS means the text was cut at AI_MAX_OUTPUT_TOKENS
  usage: AiUsage;
  contextRevision: number;        // document revision the context was read from
  proposalsRejected: number;      // count of discarded proposal attempts, plus 1 for a missing required proposal; can exceed 1 (§7.3, §9.10)
  quota: AiQuota;
};

type ErrorEvent = {               // event: error (terminal)
  messageId: string;
  userMessageId: string;
  code: AiStreamErrorCode;        // §10.2
  message: string;                // user-facing text from §10.2; never provider text
  retryable: boolean;
  usage: AiUsage | null;          // tokens consumed before the failure, if known
  requestId: string;
};
```

<!-- fixture: event.delta -->
```json
{ "messageId": "0193a0c0-5a00-7c00-8a00-000000000011", "blockIndex": 0, "text": "Here is a worked example for **3/4 + 1/8**." }
```

<!-- fixture: event.proposal -->
The `proposal` event payload is `{ "messageId": "0193a0c0-5a00-7c00-8a00-000000000011", "blockIndex": 1, "proposal": <fixture proposal.worked-example from §7.7> }`. The complete single-line form appears in the transcript in §5.5.

<!-- fixture: event.done -->
```json
{
  "messageId": "0193a0c0-5a00-7c00-8a00-000000000011",
  "userMessageId": "0193a0c0-5a00-7c00-8a00-000000000010",
  "status": "COMPLETE",
  "finishReason": "END_TURN",
  "usage": { "inputTokens": 3120, "outputTokens": 412 },
  "contextRevision": 37,
  "proposalsRejected": 0,
  "quota": { "dailyTokenLimit": 300000, "dailyTokensUsed": 18532, "resetsAt": "2026-11-22T00:00:00Z" }
}
```

<!-- fixture: event.error -->
```json
{
  "messageId": "0193a0c0-5a00-7c00-8a00-000000000011",
  "userMessageId": "0193a0c0-5a00-7c00-8a00-000000000010",
  "code": "AI_PROVIDER_UNAVAILABLE",
  "message": "The AI service is not responding right now. Please try again in a minute.",
  "retryable": true,
  "usage": null,
  "requestId": "6c1f0a8e-3b2d-4e5f-9a7b-0c1d2e3f4a5b"
}
```

### 5.5 Complete stream transcripts

These are raw response bodies. They are fixtures for the incremental parser, which must produce the same events however the bytes are split.

<!-- fixture: stream.worked-example -->
```text
: open

id: 1
event: delta
data: {"messageId":"0193a0c0-5a00-7c00-8a00-000000000011","blockIndex":0,"text":"Here is a worked example for **3/4 + 1/8**. "}

id: 2
event: delta
data: {"messageId":"0193a0c0-5a00-7c00-8a00-000000000011","blockIndex":0,"text":"The steps are ready to place on the board.\n\nAccept the suggestion to add them next to your sum."}

: keep-alive

id: 3
event: proposal
data: {"messageId":"0193a0c0-5a00-7c00-8a00-000000000011","blockIndex":1,"proposal":{"id":"0193a0c0-5a00-7c00-8a00-000000000101","summary":"Worked example: 3/4 + 1/8 in three steps","boardId":"0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01","pageId":"0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02","baseRevision":37,"operations":[{"op":"insert","element":{"id":"0193a0c0-5a00-7c00-8a00-000000000201","type":"text","pageId":"0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02","index":"a2","x":640,"y":80,"rotation":0,"opacity":1,"locked":false,"text":{"paragraphs":[{"runs":[{"text":"Worked example: 3/4 + 1/8","bold":true}]}]},"width":520,"fontFamily":"sans","fontSize":32,"color":"#FFFFFF","align":"left"}},{"op":"insert","element":{"id":"0193a0c0-5a00-7c00-8a00-000000000202","type":"text","pageId":"0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02","index":"a3","x":640,"y":140,"rotation":0,"opacity":1,"locked":false,"text":{"paragraphs":[{"runs":[{"text":"Step 1. ","bold":true},{"text":"Find a common denominator: 8."}]}]},"width":520,"fontFamily":"sans","fontSize":24,"color":"#FFFFFF","align":"left"}},{"op":"insert","element":{"id":"0193a0c0-5a00-7c00-8a00-000000000203","type":"text","pageId":"0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02","index":"a4","x":640,"y":200,"rotation":0,"opacity":1,"locked":false,"text":{"paragraphs":[{"runs":[{"text":"Step 2. ","bold":true},{"text":"Rewrite 3/4 as 6/8."}]}]},"width":520,"fontFamily":"sans","fontSize":24,"color":"#FFFFFF","align":"left"}},{"op":"insert","element":{"id":"0193a0c0-5a00-7c00-8a00-000000000204","type":"text","pageId":"0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02","index":"a5","x":640,"y":260,"rotation":0,"opacity":1,"locked":false,"text":{"paragraphs":[{"runs":[{"text":"Step 3. ","bold":true},{"text":"Add the numerators: 6/8 + 1/8 = 7/8."}]}]},"width":520,"fontFamily":"sans","fontSize":24,"color":"#FFFFFF","align":"left"}},{"op":"insert","element":{"id":"0193a0c0-5a00-7c00-8a00-000000000205","type":"shape","pageId":"0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02","index":"a6","x":630,"y":250,"rotation":0,"opacity":1,"locked":false,"shape":"rectangle","width":540,"height":56,"stroke":{"color":"#F2C94C","width":3,"dash":"solid"},"fill":null}},{"op":"insert","element":{"id":"0193a0c0-5a00-7c00-8a00-000000000206","type":"line","pageId":"0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02","index":"a7","x":560,"y":210,"rotation":0,"opacity":1,"locked":false,"points":[0,0,70,-110],"curve":"straight","stroke":{"color":"#F2C94C","width":3,"dash":"dashed"},"startArrow":"none","endArrow":"arrow"}}]}}

id: 4
event: done
data: {"messageId":"0193a0c0-5a00-7c00-8a00-000000000011","userMessageId":"0193a0c0-5a00-7c00-8a00-000000000010","status":"COMPLETE","finishReason":"END_TURN","usage":{"inputTokens":3120,"outputTokens":412},"contextRevision":37,"proposalsRejected":0,"quota":{"dailyTokenLimit":300000,"dailyTokensUsed":18532,"resetsAt":"2026-11-22T00:00:00Z"}}

```

<!-- fixture: stream.provider-error -->
```text
: open

id: 1
event: delta
data: {"messageId":"0193a0c0-5a00-7c00-8a00-000000000013","blockIndex":0,"text":"A common denominator lets us "}

id: 2
event: error
data: {"messageId":"0193a0c0-5a00-7c00-8a00-000000000013","userMessageId":"0193a0c0-5a00-7c00-8a00-000000000012","code":"AI_PROVIDER_UNAVAILABLE","message":"The AI service is not responding right now. Please try again in a minute.","retryable":true,"usage":{"inputTokens":2210,"outputTokens":7},"requestId":"6c1f0a8e-3b2d-4e5f-9a7b-0c1d2e3f4a5b"}

```

<!-- fixture: stream.unknown-event-and-multiline (parser robustness; the server never emits this form) -->
```text
: open

event: future-thing
data: {"ignored":true}

id: 1
event: delta
data: {"messageId":"0193a0c0-5a00-7c00-8a00-000000000011",
data: "blockIndex":0,"text":"Hello"}

id: 2
event: done
data: {"messageId":"0193a0c0-5a00-7c00-8a00-000000000011","userMessageId":"0193a0c0-5a00-7c00-8a00-000000000010","status":"COMPLETE","finishReason":"END_TURN","usage":{"inputTokens":900,"outputTokens":3},"contextRevision":37,"proposalsRejected":0,"quota":{"dailyTokenLimit":300000,"dailyTokensUsed":903,"resetsAt":"2026-11-22T00:00:00Z"}}

```

The two `data:` lines of the second event join with `\n` into valid JSON, because a newline between tokens is JSON whitespace.

<!-- fixture: stream.invalid.delta-missing-text (invalid; parser must raise a typed PROTOCOL_ERROR) -->
```text
id: 1
event: delta
data: {"messageId":"0193a0c0-5a00-7c00-8a00-000000000011","blockIndex":0}

```

<!-- fixture: stream.invalid.truncated (invalid; no terminal event, so STREAM_INTERRUPTED) -->
```text
: open

id: 1
event: delta
data: {"messageId":"0193a0c0-5a00-7c00-8a00-000000000011","blockIndex":0,"text":"Partial"}

```

### 5.6 Client-side error codes

The server never sends these. A6-T0 uses them for typed client errors, so the panel has one error model.

| Client code | Raised when | User-facing message |
|---|---|---|
| `STREAM_INTERRUPTED` | The connection ended or stalled for 45 s without a terminal event | "The connection was lost before the answer finished. Please try again." |
| `PROTOCOL_ERROR` | A known event's `data` is not valid JSON or fails its schema; `blockIndex` decreases; `id` is not increasing | "The assistant sent a response this app could not read. Please try again." |
| `PROPOSAL_INVALID` | A `proposal` fails client validation (§7.5). The rest of the stream continues. | "This suggestion could not be applied safely, so it was hidden." |
| `ABORTED` | The user pressed Stop (§6) | No error is shown; the message is marked "Stopped". |

## 6. Cancellation, timeouts and concurrency

### 6.1 Cancellation

There is no cancel endpoint in v1. Cancelling means closing the connection.

**Client.** The user presses Stop, closes the panel, or navigates away. The client calls `AbortController.abort()` on the `fetch`. It immediately marks the message as cancelled locally and keeps the text received so far. It never waits for a server reply.

**Server.**
1. The server detects the disconnect on its next write (an event or a heartbeat, so within about 15 s) or through the servlet async listener, whichever comes first.
2. Within 2 s of detection it cancels the provider request by closing the upstream stream, so generation and billing stop.
3. It stores the ASSISTANT message with status `CANCELLED`, the text and proposals generated so far, and the usage. If the provider did not report usage for the aborted stream, it stores an estimate (input tokens from the request's token estimate, output tokens as `ceil(characters / 4)`), and the estimate counts toward the quota.
4. It writes nothing more to the response.

This behaviour must be verified behind the production reverse proxy before AI is enabled in any shared environment (§2.2, §15 Q1).

Proposals emitted before cancellation stay valid. The panel may still offer them, and they remain in the stored conversation.

**Reload during streaming.** `GET /ai/conversations/{id}` may show an ASSISTANT message as `STREAMING`. It becomes `CANCELLED` once the server detects the disconnect. On startup the server marks every `STREAMING` message older than `AI_REQUEST_TIMEOUT_SECONDS` as `FAILED` with code `INTERNAL_ERROR`, to clean up after a crash.

### 6.2 Timeouts

| Timeout | Default | Result |
|---|---|---|
| Total generation time (`AI_REQUEST_TIMEOUT_SECONDS`) | 120 s | `error` event `AI_TIMEOUT`, message `FAILED` |
| No data from the provider (`AI_PROVIDER_IDLE_TIMEOUT_SECONDS`) | 30 s | `error` event `AI_TIMEOUT` |
| Client idle (§5.3) | 45 s | client `STREAM_INTERRUPTED` |

The servlet async timeout must exceed `AI_REQUEST_TIMEOUT_SECONDS` so the server can always send its own terminal event.

### 6.3 Concurrency

- At most one stream per conversation. A second `POST` while a message is `STREAMING` returns `409 CONFLICT` with `reason: "STREAM_IN_PROGRESS"`. The database enforces this with a partial unique index on `ai_message (conversation_id) WHERE status = 'STREAMING'` (§12.2, CC-6 (d)), so two racing requests cannot both start a stream; the loser's insert fails and it returns the same `409`.
- At most `AI_MAX_CONCURRENT_STREAMS` (default 2) streams per user across conversations, so that two browser tabs work but a script cannot open many. Exceeding it returns `429 RATE_LIMITED` with `limit: "CONCURRENT_STREAMS"`.

### 6.4 Request context across threads (revision 3, §15 Q2)

Streaming runs on async and provider threads, where the Spring Security context and the MDC `requestId` (both thread-local) are **not** available. Therefore:

1. The `ai` module captures `ownerId` (the authenticated user's ID) and `requestId` on the request thread, **before** the response is committed.
2. It passes them explicitly, as parameters or an immutable value object, to every component that runs during the stream: context assembly, the provider call, persistence of the ASSISTANT message, usage recording and the concurrency-slot release.
3. Code that runs on those threads never reads `SecurityContextHolder` or the MDC, and authorisation checks there use the captured `ownerId`.
4. Every log line written during the stream carries the captured `requestId`, which is the same value as `ErrorEvent.requestId`.

## 7. `CanvasProposal`

### 7.1 Shape

```ts
type CanvasProposal = {
  id: string;                    // UUID, server-generated
  summary: string;               // 1..300 characters, plain text, shown in the preview header
  boardId: string;               // additive field (CC-3): the board the operations target
  pageId: string;                // additive field (CC-3): every operation targets this one page
  baseRevision: number;          // additive field (CC-3): document revision the proposal was built against
  operations: ProposalOperation[]; // 1..200 operations
};

type ProposalOperation =
  | { op: 'insert'; element: Element }                 // a complete canvas v1 element
  | { op: 'update'; id: string; patch: ElementPatch }  // see §7.4
  | { op: 'delete'; id: string };
```

The serialised proposal is at most 256 KiB. A message has at most **one** proposal block in v1 (revision 3, R1; consistent with §9.10).

### 7.2 What the v1 server emits

To keep the first release small and safe, the **v1 server emits only `insert` operations**, and only these element types:

| Type | Allowed | Notes |
|---|---|---|
| `text` | yes | Plain paragraphs and runs with `bold`, `italic` or `underline` only. Mathematics is written as plain Unicode text (for example "7/8", "x² + 3x") until `teaching-tools/math` is approved (CC-7). |
| `shape` | yes | `rectangle`, `ellipse`, `triangle`, `diamond`. Optional `label`. |
| `line` | yes | Straight lines and arrows. |
| `stroke` | no | Freehand ink is not something a model should produce. |
| `image` | no | Requires an uploaded asset. AI image generation is out of scope. |
| `group` | no | The schema does not define a group's own `x` and `y` (CC-7). A6-T3 selects all inserted elements after accept, so they can be moved together. |
| `custom` | no | Not until a `customType` is approved and listed for AI use. |

`update` and `delete` are part of the contract now, and the client validates them now (§7.5), so that later intents can use them without a contract change. A server that emits them before an approved intent needs them is in breach of this contract.

### 7.3 How the server builds a proposal

The model does not write canvas JSON. It calls one provider tool (for example `propose_canvas_content`) with a small, strictly schema-checked layout description: an ordered list of items such as heading, step, question, box and arrow, each with text and relative positions. The server turns that into canvas elements, so a valid model reply always yields a valid proposal. The tool schema and the prompt are backend internals owned by Agent 3. The rules for the **output** are part of this contract:

1. `id`, every element `id`: new UUID v7 values, checked for collisions with the base document.
2. `pageId`: the request's `context.pageId`.
3. `index`: increasing fractional-index keys after the highest valid fractional-index key on the page at `baseRevision` (the equivalent of `generateNKeysBetween(maxIndex, null, n)` in the `fractional-indexing` package), in the reading order of the content. Invalid keys on the page are ignored, so one malformed key never makes every proposal on that page fail. The keys are advisory: the client re-keys inserts on apply (§7.5). (Revision 5.)
4. Position: the top-left of the content is `options.placement` if given. Otherwise it is 40 world units to the right of the selection's bounding box, or 40 units below the bounding box of all elements on the page, or `(0, 0)` on an empty page. Server-side bounds are approximate (§15 Q9). Coordinates are rounded to 2 decimal places.
5. Defaults: `rotation: 0`, `opacity: 1`, `locked: false`, no `groupId`.
6. Colours: text and line colours contrast with the page background. The text colour is whichever of `#FFFFFF` and `#1A1A1A` has the higher WCAG contrast ratio against what it is drawn on: the page background, or the fill of a filled shape (revision 5; this replaces the fixed relative-luminance threshold of 0.5). Accent colours come from a fixed server palette. All colours match `^#[0-9A-Fa-f]{6}$`.
7. Typography: `fontFamily: "sans"`, heading `fontSize` 32, body 24, fixed `width` 520 (no auto-width, so layout is predictable), `align: "left"`. Exception (revision 5): a table title spans the table, `width = max(table width, 200)` (§9.9).
8. Text: the model's text is placed into runs as plain text. Markdown syntax is not interpreted on the canvas. Control characters other than `\n` are removed. Each element's text is at most 2,000 characters. A text element or list item whose text is empty after this clean-up makes the proposal invalid (rule 9; revision 5). Empty table cells are allowed and have no `label` (§9.9).
9. Validation: each element is validated against the canvas v1 JSON Schema element definition and the invariants, applied to the base document plus the proposal (unique IDs, unique indexes per page, page element limit). A proposal that fails is **discarded**, not repaired. It is counted in `done.proposalsRejected`. If the reply then has no text and no valid proposal, the stream ends with `error` `AI_OUTPUT_INVALID`. This also applies when the reply stops at the token limit (`MAX_TOKENS`) having produced no text and no valid proposal (revision 5).

### 7.4 `update` patches

```ts
// Shallow merge at the top level. Nested objects (text, stroke, fill, label, crop) are replaced whole.
type ElementPatch = Partial<Omit<Element, 'id' | 'type' | 'pageId'>>;
```

- `id`, `type` and `pageId` may not appear in a patch.
- A key whose value is `null` sets the field to `null` when the field is nullable (`text.width`, `image.crop`, `shape.stroke`, `shape.fill`). It removes the field when it is optional (`groupId`, `label`, `sides`). The schema has no field that is both, so this is unambiguous.
- The patch may only contain keys that exist on the target element's type.
- The merged element must validate as a complete element.

### 7.5 Client validation rules (A6-T0 and A6-T3)

The client validates every proposal with Zod **when it arrives** and again **when the user accepts it** against the then-current document. A proposal that fails any rule is rejected **as a whole** (`PROPOSAL_INVALID`). Partial acceptance is a user choice in A6-T3, never an automatic fallback.

1. The envelope matches §7.1: UUIDs, `summary` length, 1 to 200 operations, at most 256 KiB serialised.
2. `boardId` equals the open board. `pageId` exists in the current document.
3. Each element ID appears in at most one operation in the proposal.
4. `insert`:
   - `element` passes the `@cat/contracts` canvas v1 element schema.
   - `element.pageId === proposal.pageId`.
   - `element.id` is not in the current document.
   - `element.type` is in the AI allow-list (§7.2): `text`, `shape` (four kinds), `line`.
   - `locked` is `false`. There is no `groupId`.
   - `x` and `y` are finite, with absolute value at most 1,000,000.
5. `update`: the target exists, is on `proposal.pageId` and is not locked. The patch follows §7.4. The merged element passes the element schema.
6. `delete`: the target exists, is on `proposal.pageId` and is not locked.
7. Applying the whole proposal keeps the document within the schema invariants: at most 10,000 elements per page, at most 5 MB, and **canvas invariant 2**: no `groupId` may reference a missing or non-`group` element after an `update` or `delete` (for example, deleting a group must not leave members pointing at it). The engine checks all of these in its transaction (revision 3, R7; CR-A6-3).
8. The proposal is allowed for the intent of the USER message that produced it, and has no more operations than that intent's cap (§9.10), and the message has at most one proposal (§7.1). (Revisions 2 and 3.)

**On apply (A6-T3):**
- All accepted operations are applied in one engine `transaction`, which is one undo step.
- Insert indexes are re-keyed **above the current top element** of the page, keeping the proposal's relative order. This prevents index collisions with content added after `baseRevision`. The server's `index` values are advisory and guarantee only valid relative order (revision 5).
- When the current document revision is greater than `baseRevision`, the preview says "The board changed since this suggestion was made" and the user can still accept after re-validation.

### 7.6 Text and Markdown safety

`text` blocks are untrusted Markdown. The client renders them with a sanitising renderer: no raw HTML, only `http` and `https` link targets, links shown with their destination and opened with `rel="noopener noreferrer"`, and **no remote images** (an image URL could leak data). The server does not sanitise Markdown. It only removes control characters other than `\n` and `\t`.

### 7.7 Proposal fixtures

<!-- fixture: proposal.worked-example (valid) -->
```json
{
  "id": "0193a0c0-5a00-7c00-8a00-000000000101",
  "summary": "Worked example: 3/4 + 1/8 in three steps",
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
  "baseRevision": 37,
  "operations": [
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000201",
        "type": "text",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a2", "x": 640, "y": 80, "rotation": 0, "opacity": 1, "locked": false,
        "text": { "paragraphs": [{ "runs": [{ "text": "Worked example: 3/4 + 1/8", "bold": true }] }] },
        "width": 520, "fontFamily": "sans", "fontSize": 32, "color": "#FFFFFF", "align": "left"
      }
    },
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000202",
        "type": "text",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a3", "x": 640, "y": 140, "rotation": 0, "opacity": 1, "locked": false,
        "text": { "paragraphs": [{ "runs": [{ "text": "Step 1. ", "bold": true }, { "text": "Find a common denominator: 8." }] }] },
        "width": 520, "fontFamily": "sans", "fontSize": 24, "color": "#FFFFFF", "align": "left"
      }
    },
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000203",
        "type": "text",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a4", "x": 640, "y": 200, "rotation": 0, "opacity": 1, "locked": false,
        "text": { "paragraphs": [{ "runs": [{ "text": "Step 2. ", "bold": true }, { "text": "Rewrite 3/4 as 6/8." }] }] },
        "width": 520, "fontFamily": "sans", "fontSize": 24, "color": "#FFFFFF", "align": "left"
      }
    },
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000204",
        "type": "text",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a5", "x": 640, "y": 260, "rotation": 0, "opacity": 1, "locked": false,
        "text": { "paragraphs": [{ "runs": [{ "text": "Step 3. ", "bold": true }, { "text": "Add the numerators: 6/8 + 1/8 = 7/8." }] }] },
        "width": 520, "fontFamily": "sans", "fontSize": 24, "color": "#FFFFFF", "align": "left"
      }
    },
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000205",
        "type": "shape",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a6", "x": 630, "y": 250, "rotation": 0, "opacity": 1, "locked": false,
        "shape": "rectangle", "width": 540, "height": 56,
        "stroke": { "color": "#F2C94C", "width": 3, "dash": "solid" },
        "fill": null
      }
    },
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000206",
        "type": "line",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a7", "x": 560, "y": 210, "rotation": 0, "opacity": 1, "locked": false,
        "points": [0, 0, 70, -110],
        "curve": "straight",
        "stroke": { "color": "#F2C94C", "width": 3, "dash": "dashed" },
        "startArrow": "none", "endArrow": "arrow"
      }
    }
  ]
}
```

<!-- fixture: proposal.practice-questions (valid) -->
```json
{
  "id": "0193a0c0-5a00-7c00-8a00-000000000102",
  "summary": "Two practice questions on adding fractions",
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
  "baseRevision": 38,
  "operations": [
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000211",
        "type": "shape",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a8", "x": 0, "y": 600, "rotation": 0, "opacity": 1, "locked": false,
        "shape": "rectangle", "width": 560, "height": 180,
        "stroke": { "color": "#FFFFFF", "width": 2, "dash": "dotted" },
        "fill": null,
        "label": { "paragraphs": [{ "runs": [{ "text": "Practice", "italic": true }] }] }
      }
    },
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000212",
        "type": "text",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a9", "x": 20, "y": 620, "rotation": 0, "opacity": 1, "locked": false,
        "text": { "paragraphs": [
          { "runs": [{ "text": "1. ", "bold": true }, { "text": "1/2 + 1/4 = ?" }] },
          { "runs": [{ "text": "2. ", "bold": true }, { "text": "2/3 + 1/6 = ?" }] }
        ] },
        "width": 520, "fontFamily": "sans", "fontSize": 24, "color": "#FFFFFF", "align": "left"
      }
    }
  ]
}
```

<!-- fixture: proposal.update-delete (valid for client validation; the v1 server does not emit update or delete, §7.2) -->
Base document: the canvas schema §7 example, plus the selected text element `…9e11` at index `a1`.
```json
{
  "id": "0193a0c0-5a00-7c00-8a00-000000000103",
  "summary": "Highlight the sum and remove the stray ink",
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
  "baseRevision": 37,
  "operations": [
    { "op": "update", "id": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e11", "patch": { "color": "#F2C94C", "fontSize": 36 } },
    { "op": "delete", "id": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e10" }
  ]
}
```

<!-- fixture: proposal.invalid.bad-colour (invalid: colour fails ^#[0-9A-Fa-f]{6}$) -->
```json
{
  "id": "0193a0c0-5a00-7c00-8a00-000000000104",
  "summary": "Bad colour",
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
  "baseRevision": 37,
  "operations": [
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000221",
        "type": "text",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a2", "x": 0, "y": 0, "rotation": 0, "opacity": 1, "locked": false,
        "text": { "paragraphs": [{ "runs": [{ "text": "Hello" }] }] },
        "width": 520, "fontFamily": "sans", "fontSize": 24, "color": "red", "align": "left"
      }
    }
  ]
}
```

<!-- fixture: proposal.invalid.patch-changes-type (invalid: patch contains "type") -->
```json
{
  "id": "0193a0c0-5a00-7c00-8a00-000000000105",
  "summary": "Illegal patch",
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
  "baseRevision": 37,
  "operations": [
    { "op": "update", "id": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e11", "patch": { "type": "shape" } }
  ]
}
```

<!-- fixture: proposal.invalid.page-mismatch (invalid: element.pageId differs from proposal.pageId) -->
```json
{
  "id": "0193a0c0-5a00-7c00-8a00-000000000106",
  "summary": "Wrong page",
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
  "baseRevision": 37,
  "operations": [
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000231",
        "type": "line",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e03",
        "index": "a2", "x": 0, "y": 0, "rotation": 0, "opacity": 1, "locked": false,
        "points": [0, 0, 100, 0], "curve": "straight",
        "stroke": { "color": "#FFFFFF", "width": 2, "dash": "solid" },
        "startArrow": "none", "endArrow": "none"
      }
    }
  ]
}
```

<!-- fixture: proposal.invalid.disallowed-type (invalid: stroke is not in the AI allow-list) -->
```json
{
  "id": "0193a0c0-5a00-7c00-8a00-000000000107",
  "summary": "Ink from AI",
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
  "baseRevision": 37,
  "operations": [
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000241",
        "type": "stroke",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a2", "x": 0, "y": 0, "rotation": 0, "opacity": 1, "locked": false,
        "tool": "pen", "points": [0, 0, 0.5, 10, 10, 0.5],
        "color": "#FFFFFF", "size": 4, "smoothing": 0.5, "isComplete": true
      }
    }
  ]
}
```

## 8. Context assembly

### 8.1 Principles

1. **IDs in, content fetched.** The request carries only `AiContext` IDs (§3.2). The server loads everything else through the owning modules' public APIs: `board` for the document, `curriculum` for the lesson (module-boundaries §4). The `ai` module never joins across tables.
2. **Authorisation on every ID.** The conversation, board and lesson must belong to the caller, or the server returns `404`. `context.boardId` must equal the conversation's `boardId`. The page and selection are checked against the **saved** document at its current revision. The server never uses any client-sent content, and there is no field for it.
3. **What the user sees is what is sent.** The composer chip shows board, page, selection count and lesson (A6-T2). The server sends nothing outside the sources listed in §8.2. The stored USER message records the context IDs.
4. **Deterministic, bounded, no extra model calls.** In v1 "summarisation" means structured extraction plus truncation with explicit markers. The server makes exactly one model call per message, so cost and latency stay predictable. Summarising long history with a model is a later option (§14 CC-9).
5. **Board and lesson content is untrusted data.** It is placed inside clearly delimited data sections, never in the system or instruction position. See `provider-recommendation.md` §6.

### 8.2 Sources, extraction and caps

Caps are in characters of the extracted text, which can be measured exactly. At roughly 4 characters per token, the worst case is about 15,000 input tokens plus the system prompt.

| Section | Source | What is extracted | Cap |
|---|---|---|---|
| User message | request | `text` | 4,000 (validated; `400` if longer) |
| Board header | `board` API | Board title; page title and position ("Page 2 of 5"); background colour (needed for colour choice) | 500 |
| Selected elements | document, `selectedElementIds` | Every selected element, in reading order (by `y`, then `x`), as described in §8.3 | 8,000 |
| Rest of current page | document | Other elements on the page, in reading order | 6,000 |
| Other pages | document | Page titles only (`LESSON_NOTES`: see §8.4) | 2,000 |
| Lesson | `curriculum` API, `lessonId`. A lesson whose course is soft-deleted counts as not found (R4) and contributes nothing. | Course title, subject, grade level, unit title, lesson title, duration, objectives (≤ 2,000), notes (≤ 3,000). Resources: labels only. | 6,000 |
| Conversation history | `ai` tables | Most recent messages, newest kept first (§8.5) | 16,000 |

When a section exceeds its cap, the server keeps whole items from the start until the next one would not fit, and then appends a marker such as `[12 more elements not shown]`. A single item longer than its per-item cap is cut at a word boundary and ends with `…`.

### 8.3 Element extraction

Each element is described by a short local reference (`e1`, `e2`, and so on) and a one-line description. UUIDs are not sent to the model. The server keeps the mapping if a later intent needs it.

| Element | Description sent | Per-item cap |
|---|---|---|
| `text` | `[text] "<plain text of all runs; paragraphs joined by newline>"` | 1,000 |
| `shape` | `[rectangle] label "<label text>"`, or `[ellipse]` with no label | 300 |
| `line` | `[arrow]` when either end has an arrowhead, else `[line]` | — |
| `stroke` | Not listed one by one. One summary line per page: `[ink] 42 freehand strokes (not readable)` | — |
| `image` | `[image]`. No filename, no pixels. Filenames can contain personal data. | — |
| `group` | Not listed. Its members are listed. | — |
| `custom` `curriculum/pdf-page` | `[pdf page N]`. No filename and no extracted text in v1. | — |
| `custom` `teaching-tools/math` (once approved) | `[math] <latex>` | 500 |
| `custom` `teaching-tools/function-graph` (once approved) | `[graph] y = <expr>; …` | 300 |
| other `custom` | `[<customType>]` | — |

Ink, images and PDF pages are counted but not interpreted. The assistant is told that such content exists and that it cannot read it, so it does not invent what a drawing shows.

### 8.4 Per-intent context

| Intent | Selected | Rest of page | Other pages | Lesson | History |
|---|---|---|---|---|---|
| `EXPLAIN` | yes | yes | titles | yes | yes |
| `WORKED_EXAMPLE` | yes | yes | titles | yes | yes |
| `PRACTICE_QUESTIONS` | yes | yes | titles | yes | yes |
| `LESSON_NOTES` | — | — | **all pages' text, in page order**: 24,000 in total, split evenly per page, with unused space passed on to later pages. This replaces the "selected", "rest of page" and "other pages" rows. | yes | no |
| `GENERAL` | yes | yes | titles | yes | yes |
| `SUMMARIZE` | yes | yes (when nothing is selected, the current page is the text to summarise) | titles | yes | no |
| `WORKSHEET` | yes | yes | titles | yes | yes |
| `MIND_MAP` | yes | yes | titles | yes | yes |
| `TABLE` | yes | yes | titles | yes | yes |

For `SUMMARIZE`, `MIND_MAP` and `TABLE` the source text is, in priority order: the selected elements; otherwise the text the user typed in the message (up to the 4,000-character message cap); otherwise the current page. Imported documents are **not** readable in v1 (§8.6: no PDF text and no image pixels), so "summarise a document" means summarising board text or pasted text. When the only content is ink, images or PDF pages, the reply says it cannot read them. See CC-10 for document text.

### 8.5 History

The server includes previous messages in this conversation, newest first, until the 16,000-character cap, and then restores chronological order. When older messages are dropped it adds `[N earlier messages not shown]`. A previous proposal block is represented by its `summary` (for example `[Suggested canvas content: Worked example: 3/4 + 1/8 in three steps]`), not by its operations. `FAILED` and `CANCELLED` assistant messages are included as their partial text, marked as incomplete.

### 8.6 Excluded data, always

- The user's email, display name and user ID, and any other user's data.
- Other boards and conversations.
- Asset filenames, asset bytes, image pixels and PDF text.
- Session, cookie, request and IP data.
- Element IDs, which are replaced by local references.

This is the technical side of the "no student personal data" rule. The organisational side, which covers what teachers type, is in `provider-recommendation.md` §5.

## 9. Initial use cases

Each use case is a value of `intent`. The intent selects the system instructions, the context (§8.4) and whether proposals are allowed. In the panel the user chooses an intent through quick actions. Typing freely in an existing conversation sends `GENERAL`.

### 9.1 Explain a concept (`EXPLAIN`)

- **Input:** the user's question, usually with a selected term, problem or diagram label.
- **Output:** a Markdown explanation pitched at the lesson's grade level when one is known. The default length is about 150 to 400 words. It may include an analogy and a quick check-for-understanding question.
- **Proposals:** none. The server does not offer the canvas tool for this intent.

### 9.2 Generate a worked example onto the canvas (`WORKED_EXAMPLE`)

- **Input:** a problem, either selected on the board or typed.
- **Output:** a short text block that introduces the example and states any assumptions, followed by **exactly one** proposal: a title and numbered steps as `text` elements, optionally with a highlight box around the answer and arrows (§7.7 `proposal.worked-example`). At most 40 operations.
- If the model cannot produce a valid proposal, the user gets the steps as text and `done.proposalsRejected` is at least 1 (revision 5: it is a count). The panel tells the teacher that the board suggestion couldn't be used. That is an honest fallback, not an error.

### 9.3 Create practice questions (`PRACTICE_QUESTIONS`)

- **Input:** a topic, or a selection to base questions on. `options.questionCount` is 1 to 10, default 5.
- **Output:** a text block with the questions and, under a separate "Answers" heading, worked answers for the teacher, followed by **one** proposal that places **only the questions** on the board (§7.7 `proposal.practice-questions`). This way answers never appear on a board the class can see unless the teacher puts them there.

### 9.4 Summarise a board into lesson notes (`LESSON_NOTES`)

- **Input:** the whole board (§8.4) and the lesson if one is given.
- **Output:** Markdown lesson notes with fixed headings: *Objectives covered*, *Key points* (by page), *Vocabulary*, *Misconceptions to watch*, *Follow-up ideas*. Where the board consists mainly of ink or images, the notes say that this content could not be read.
- **Proposals:** none. The panel offers "Copy". Saving into `lesson.notes` is not part of v1 because it would be an AI-initiated curriculum write. A later "Save to lesson notes" action would be a normal user-initiated `PATCH /lessons/{id}` (follow-up, §16).

### 9.5 Follow-up (`GENERAL`)

A free-form turn in an existing conversation, such as "make step 2 simpler". The output is text, with **at most one** proposal (inserts only, as in §7.2).

### 9.6 Summarise text (`SUMMARIZE`, revision 2)

- **Input:** the source text in §8.4 priority order: the selection, else text pasted into the message, else the current page.
- **Output:** Markdown with a one-sentence gist followed by 3 to 7 key points. It names what it could not read (ink, images, PDF pages). The default length is at most about 200 words.
- **Proposals:** none. The panel offers "Copy". Placing a summary on the board is a `GENERAL` follow-up ("put this on the board").

<!-- fixture: post-message.request.summarize -->
```json
{
  "text": "Summarise the selected notes in plain language.",
  "intent": "SUMMARIZE",
  "context": {
    "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
    "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
    "selectedElementIds": ["0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e11"],
    "lessonId": null
  }
}
```

### 9.7 Generate a worksheet (`WORKSHEET`, revision 2)

- **Input:** a topic or a selection. `options.questionCount` is 1 to 20, default 10.
- **Output:** a Markdown worksheet with fixed headings: *Title*, *Instructions*, then questions grouped under *Warm-up*, *Practice* and *Challenge*, and finally a separate *Answer key* section for the teacher. Question types are short answer, multiple choice (options labelled A to D) and fill in the blank.
- **Proposals:** **exactly one**, containing the title, the instructions and the questions as `text` elements, optionally inside labelled `rectangle` frames per section. **Answers are never in the proposal**, as in §9.3. At most 60 operations.
- Printing and exporting a worksheet file are out of scope for v1. The panel offers "Copy".

<!-- fixture: post-message.request.worksheet -->
```json
{
  "text": "A worksheet on equivalent fractions for Year 6, mixed question types.",
  "intent": "WORKSHEET",
  "context": {
    "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
    "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
    "selectedElementIds": [],
    "lessonId": "0193a0b3-4c2d-7e10-8b1a-6c0d2e3f4a01"
  },
  "options": { "placement": { "x": 0, "y": 900 }, "questionCount": 12 }
}
```

### 9.8 Generate a mind map (`MIND_MAP`, revision 2)

- **Input:** the source text in §8.4 priority order.
- **Output:** a short text block naming the central idea and branches, followed by **exactly one** proposal:
  - one central `ellipse` shape with the central idea as its `label`;
  - 2 to 8 branch `rectangle` shapes with labels, arranged around the centre;
  - optionally up to 4 child `rectangle` shapes per branch;
  - one straight `line` (no arrowheads) from each parent's edge to each child's edge.
  - Labels are at most 80 characters. At most 100 operations.
- The model supplies only the tree (labels and nesting). The server computes the layout (§7.3), so a valid tree always yields a valid proposal.

<!-- fixture: post-message.request.mind-map -->
```json
{
  "text": "Make a mind map of the main ideas about fractions.",
  "intent": "MIND_MAP",
  "context": {
    "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
    "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
    "selectedElementIds": [],
    "lessonId": null
  },
  "options": { "placement": { "x": 0, "y": 0 } }
}
```

<!-- fixture: proposal.mind-map (valid) -->
```json
{
  "id": "0193a0c0-5a00-7c00-8a00-000000000108",
  "summary": "Mind map: Fractions with 2 branches",
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
  "baseRevision": 37,
  "operations": [
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000251",
        "type": "shape",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a2", "x": 0, "y": 0, "rotation": 0, "opacity": 1, "locked": false,
        "shape": "ellipse", "width": 240, "height": 100,
        "stroke": { "color": "#F2C94C", "width": 3, "dash": "solid" },
        "fill": { "color": "#2E5240" },
        "label": { "paragraphs": [{ "runs": [{ "text": "Fractions", "bold": true }] }] }
      }
    },
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000252",
        "type": "shape",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a3", "x": 320, "y": -100, "rotation": 0, "opacity": 1, "locked": false,
        "shape": "rectangle", "width": 220, "height": 70,
        "stroke": { "color": "#FFFFFF", "width": 2, "dash": "solid" },
        "fill": null,
        "label": { "paragraphs": [{ "runs": [{ "text": "Equivalent fractions" }] }] }
      }
    },
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000253",
        "type": "shape",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a4", "x": 320, "y": 130, "rotation": 0, "opacity": 1, "locked": false,
        "shape": "rectangle", "width": 220, "height": 70,
        "stroke": { "color": "#FFFFFF", "width": 2, "dash": "solid" },
        "fill": null,
        "label": { "paragraphs": [{ "runs": [{ "text": "Common denominators" }] }] }
      }
    },
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000254",
        "type": "line",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a5", "x": 240, "y": 50, "rotation": 0, "opacity": 1, "locked": false,
        "points": [0, 0, 80, -115], "curve": "straight",
        "stroke": { "color": "#FFFFFF", "width": 2, "dash": "solid" },
        "startArrow": "none", "endArrow": "none"
      }
    },
    {
      "op": "insert",
      "element": {
        "id": "0193a0c0-5a00-7c00-8a00-000000000255",
        "type": "line",
        "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
        "index": "a6", "x": 240, "y": 50, "rotation": 0, "opacity": 1, "locked": false,
        "points": [0, 0, 80, 115], "curve": "straight",
        "stroke": { "color": "#FFFFFF", "width": 2, "dash": "solid" },
        "startArrow": "none", "endArrow": "none"
      }
    }
  ]
}
```

### 9.9 Generate a table (`TABLE`, revision 2)

- **Input:** the source text in §8.4 priority order, and the user's description of the columns ("a table of fraction, decimal and percentage").
- **Output:** a text block that contains the same table as a Markdown (GFM) table, so the teacher can copy it, followed by **exactly one** proposal:
  - an optional title `text` element above the table, as wide as the table: `width = max(table width, 200)` (revision 5; §7.3 rule 7);
  - one `rectangle` shape per cell, all cells in a row the same height and all cells in a column the same width, with the cell text as the `label`;
  - header cells have bold labels and a fill from the server palette.
  - At most 12 rows including the header, at most 6 columns, and at most 200 characters per cell. At most 80 operations.
- Tables are made of ordinary shapes because canvas v1 has no table element. Editing a cell means editing that shape's label. A real table element would be a canvas schema change (not proposed in v1).

<!-- fixture: post-message.request.table -->
```json
{
  "text": "Make a table comparing fractions and decimals for the values on this page.",
  "intent": "TABLE",
  "context": {
    "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
    "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
    "selectedElementIds": [],
    "lessonId": null
  },
  "options": { "placement": { "x": 0, "y": 600 } }
}
```

<!-- fixture: proposal.table (valid) -->
```json
{
  "id": "0193a0c0-5a00-7c00-8a00-000000000109",
  "summary": "Table: fractions and decimals (3 rows, 2 columns)",
  "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
  "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
  "baseRevision": 37,
  "operations": [
    { "op": "insert", "element": { "id": "0193a0c0-5a00-7c00-8a00-000000000261", "type": "text", "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02", "index": "a2", "x": 0, "y": 590, "rotation": 0, "opacity": 1, "locked": false, "text": { "paragraphs": [{ "runs": [{ "text": "Fractions and decimals", "bold": true }] }] }, "width": 400, "fontFamily": "sans", "fontSize": 32, "color": "#FFFFFF", "align": "left" } },
    { "op": "insert", "element": { "id": "0193a0c0-5a00-7c00-8a00-000000000262", "type": "shape", "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02", "index": "a3", "x": 0, "y": 640, "rotation": 0, "opacity": 1, "locked": false, "shape": "rectangle", "width": 200, "height": 48, "stroke": { "color": "#FFFFFF", "width": 2, "dash": "solid" }, "fill": { "color": "#2E5240" }, "label": { "paragraphs": [{ "runs": [{ "text": "Fraction", "bold": true }] }] } } },
    { "op": "insert", "element": { "id": "0193a0c0-5a00-7c00-8a00-000000000263", "type": "shape", "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02", "index": "a4", "x": 200, "y": 640, "rotation": 0, "opacity": 1, "locked": false, "shape": "rectangle", "width": 200, "height": 48, "stroke": { "color": "#FFFFFF", "width": 2, "dash": "solid" }, "fill": { "color": "#2E5240" }, "label": { "paragraphs": [{ "runs": [{ "text": "Decimal", "bold": true }] }] } } },
    { "op": "insert", "element": { "id": "0193a0c0-5a00-7c00-8a00-000000000264", "type": "shape", "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02", "index": "a5", "x": 0, "y": 688, "rotation": 0, "opacity": 1, "locked": false, "shape": "rectangle", "width": 200, "height": 48, "stroke": { "color": "#FFFFFF", "width": 2, "dash": "solid" }, "fill": null, "label": { "paragraphs": [{ "runs": [{ "text": "1/2" }] }] } } },
    { "op": "insert", "element": { "id": "0193a0c0-5a00-7c00-8a00-000000000265", "type": "shape", "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02", "index": "a6", "x": 200, "y": 688, "rotation": 0, "opacity": 1, "locked": false, "shape": "rectangle", "width": 200, "height": 48, "stroke": { "color": "#FFFFFF", "width": 2, "dash": "solid" }, "fill": null, "label": { "paragraphs": [{ "runs": [{ "text": "0.5" }] }] } } },
    { "op": "insert", "element": { "id": "0193a0c0-5a00-7c00-8a00-000000000266", "type": "shape", "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02", "index": "a7", "x": 0, "y": 736, "rotation": 0, "opacity": 1, "locked": false, "shape": "rectangle", "width": 200, "height": 48, "stroke": { "color": "#FFFFFF", "width": 2, "dash": "solid" }, "fill": null, "label": { "paragraphs": [{ "runs": [{ "text": "3/4" }] }] } } },
    { "op": "insert", "element": { "id": "0193a0c0-5a00-7c00-8a00-000000000267", "type": "shape", "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02", "index": "a8", "x": 200, "y": 736, "rotation": 0, "opacity": 1, "locked": false, "shape": "rectangle", "width": 200, "height": 48, "stroke": { "color": "#FFFFFF", "width": 2, "dash": "solid" }, "fill": null, "label": { "paragraphs": [{ "runs": [{ "text": "0.75" }] }] } } }
  ]
}
```

### 9.10 Per-intent proposal rules (summary)

| Intent | Proposals per reply | Max operations | Answers on the board |
|---|---|---|---|
| `EXPLAIN`, `LESSON_NOTES`, `SUMMARIZE` | 0 | — | — |
| `WORKED_EXAMPLE` | exactly 1 (or 0 with `proposalsRejected` ≥ 1) | 40 | n/a |
| `PRACTICE_QUESTIONS` | exactly 1 (or 0 with `proposalsRejected` ≥ 1) | 40 | never |
| `WORKSHEET` | exactly 1 (or 0 with `proposalsRejected` ≥ 1) | 60 | never |
| `MIND_MAP` | exactly 1 (or 0 with `proposalsRejected` ≥ 1) | 100 | n/a |
| `TABLE` | exactly 1 (or 0 with `proposalsRejected` ≥ 1) | 80 | n/a |
| `GENERAL` | at most 1 | 40 | n/a |

"Exactly 1" also allows **0** when the reply ends with `finishReason: "MAX_TOKENS"` before the proposal, ends with an `error` event, or is cancelled before the proposal is sent (revision 3, R5). A reply that stops at `MAX_TOKENS` with no text and no valid proposal ends with `AI_OUTPUT_INVALID` instead (§7.3 rule 9, revision 5). The client never requires a proposal; it only enforces the maximum.

`done.proposalsRejected` is a count (revision 5): every proposal attempt the server discarded (invalid, a second proposal, or a call under an intent that allows none), plus 1 when an intent that requires a proposal produced none. It can be greater than 1. When it is greater than 0, the panel shows the teacher a short note, for example "The board suggestion couldn't be used."

The client uses this table as a guard: a proposal for an intent that allows none, or over its operation cap, is rejected as `PROPOSAL_INVALID` (§7.5). This keeps one wrong server behaviour from reaching the canvas.

<!-- fixture: post-message.request.invalid.question-count-wrong-intent (invalid: questionCount is only allowed with PRACTICE_QUESTIONS and WORKSHEET) -->
```json
{
  "text": "Make a mind map.",
  "intent": "MIND_MAP",
  "context": {
    "boardId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e01",
    "pageId": "0193a0b2-7c1e-7a10-9a3e-2f6d1c7b9e02",
    "selectedElementIds": [],
    "lessonId": null
  },
  "options": { "questionCount": 3 }
}
```

## 10. Failure modes

### 10.1 Before the stream (HTTP problem responses)

| Situation | HTTP | `code` | User-facing message (panel) |
|---|---|---|---|
| Not signed in | 401 | `UNAUTHENTICATED` | Shell handles it: redirect to sign-in. |
| CSRF token missing or invalid | 403 | `CSRF_INVALID` (CR-A3-1, R6) | "Your session expired. Reload the page and try again." (`@cat/api-client` first re-primes the token and retries once.) |
| AI disabled or not configured | 503 | `FEATURE_DISABLED` | "AI assistant is not configured on this server." (The panel shows this from capabilities without making a request.) |
| `Content-Type` is not `application/json` | 415 | `UNSUPPORTED_MEDIA_TYPE` | "Something went wrong sending your message." |
| Body over 64 KiB | 413 | `PAYLOAD_TOO_LARGE` | "That message is too long." |
| Body sent as `application/json` that does not parse; empty or over-long text; an `intent` outside the enum (`errors[].field: "intent"`); an integer field sent as a fraction or a string; unknown field; more than 200 selected IDs (revision 5) | 400 | `VALIDATION_FAILED` | Field message, for example "Messages can be at most 4,000 characters." |
| Conversation, board or lesson not found or not owned (including a lesson of a soft-deleted course, R4) | 404 | `NOT_FOUND` | "This conversation or board is no longer available." |
| `context.boardId` differs from the conversation's board | 400 | `VALIDATION_FAILED` | "This conversation belongs to a different board." |
| `pageId` not in the document, or selected IDs missing or on another page | 400 | `VALIDATION_FAILED` (`errors[].field` such as `context.selectedElementIds[0]`) | "Your selection changed before it was sent. Please try again." |
| A reply is already streaming in this conversation | 409 | `CONFLICT`, `reason: "STREAM_IN_PROGRESS"` | "Wait for the current answer to finish, or stop it." On `DELETE` (§4.5): "Stop the current answer before deleting this conversation." |
| Conversation has 100 messages | 409 | `CONFLICT`, `reason: "CONVERSATION_FULL"` | "This conversation is full. Start a new one to continue." |
| Board deleted after the conversation was created (checked before the "different board" `400`; revision 5) | 409 | `CONFLICT`, `reason: "BOARD_UNAVAILABLE"` | "The board for this conversation was deleted. You can still read it." |
| Too many requests per minute | 429 | `RATE_LIMITED`, `limit: "REQUESTS_PER_MINUTE"` | "You're sending messages quickly. Try again in {n} seconds." |
| Too many concurrent streams | 429 | `RATE_LIMITED`, `limit: "CONCURRENT_STREAMS"` | "Another answer is still being written in a different tab." |
| Daily token quota used up | 429 | `RATE_LIMITED`, `limit: "DAILY_TOKENS"` | "You've reached today's AI limit. It resets at {local time}." |
| Server-wide daily budget used up (optional) | 429 | `RATE_LIMITED`, `limit: "SERVICE_DAILY_TOKENS"` | "The AI assistant has reached its limit for today. Try again tomorrow." |
| Too many conversations created | 429 | `RATE_LIMITED`, `limit: "CONVERSATIONS_PER_HOUR"` | "You've started a lot of conversations. Try again later." |
| Unexpected server error | 500 | `INTERNAL_ERROR` | "Something went wrong. Please try again." |

Problem examples:

<!-- fixture: problem.rate-limited.daily -->
```json
{
  "type": "https://chalkandtalk.app/problems/rate-limited",
  "title": "Rate limit exceeded",
  "status": 429,
  "detail": "Daily AI token quota reached",
  "instance": "/api/v1/ai/conversations/0193a0c0-5a00-7c00-8a00-000000000001/messages",
  "code": "RATE_LIMITED",
  "limit": "DAILY_TOKENS",
  "retryAfterSeconds": 18240,
  "resetsAt": "2026-11-22T00:00:00Z",
  "requestId": "2b7e4c1a-9d3f-4a6b-8e2c-1f0a9b8c7d6e"
}
```

<!-- fixture: problem.rate-limited.per-minute -->
```json
{
  "type": "https://chalkandtalk.app/problems/rate-limited",
  "title": "Rate limit exceeded",
  "status": 429,
  "detail": "Too many AI requests per minute",
  "instance": "/api/v1/ai/conversations/0193a0c0-5a00-7c00-8a00-000000000001/messages",
  "code": "RATE_LIMITED",
  "limit": "REQUESTS_PER_MINUTE",
  "retryAfterSeconds": 23,
  "resetsAt": "2026-11-21T10:12:00Z",
  "requestId": "4d1e2f3a-5b6c-4d7e-8f9a-0b1c2d3e4f5a"
}
```

<!-- fixture: problem.feature-disabled -->
```json
{
  "type": "https://chalkandtalk.app/problems/feature-disabled",
  "title": "Feature disabled",
  "status": 503,
  "detail": "The AI assistant is not configured on this server",
  "instance": "/api/v1/ai/conversations",
  "code": "FEATURE_DISABLED",
  "requestId": "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d"
}
```

<!-- fixture: problem.conflict.stream-in-progress -->
```json
{
  "type": "https://chalkandtalk.app/problems/conflict",
  "title": "Conflict",
  "status": 409,
  "detail": "A reply is already streaming in this conversation",
  "instance": "/api/v1/ai/conversations/0193a0c0-5a00-7c00-8a00-000000000001/messages",
  "code": "CONFLICT",
  "reason": "STREAM_IN_PROGRESS",
  "requestId": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d"
}
```

<!-- fixture: problem.validation.selection -->
```json
{
  "type": "https://chalkandtalk.app/problems/validation",
  "title": "Validation failed",
  "status": 400,
  "detail": "context.selectedElementIds[0] is not an element on the page",
  "instance": "/api/v1/ai/conversations/0193a0c0-5a00-7c00-8a00-000000000001/messages",
  "code": "VALIDATION_FAILED",
  "errors": [{ "field": "context.selectedElementIds[0]", "message": "is not an element on the page" }],
  "requestId": "7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2910"
}
```

<!-- fixture: problem.not-found -->
```json
{
  "type": "https://chalkandtalk.app/problems/not-found",
  "title": "Not found",
  "status": 404,
  "detail": "Conversation not found",
  "instance": "/api/v1/ai/conversations/0193a0c0-5a00-7c00-8a00-0000000000ff",
  "code": "NOT_FOUND",
  "requestId": "0f1e2d3c-4b5a-4697-8877-665544332211"
}
```

`429` responses also carry the `Retry-After` header in seconds.

**Problem `type` URIs (CR-A3-2).** Each `code` has an explicit slug under `https://chalkandtalk.app/problems/`, listed in API §1 (for example `validation`, `internal`, `not-found`, `conflict`, `rate-limited`, `feature-disabled`, `csrf-invalid`). Slugs are not derived mechanically from codes. API §1 is the source of truth.

**Extension members (CC-2, approved with amendments).** `limit`, `retryAfterSeconds` and `resetsAt` (on `429`) and `reason` (on `409`) are defined once in API §1 for **all** endpoints, not only AI. For example, the login `429` sends them too. `ApiError` in `@cat/api-client` exposes them (A1-T5).

### 10.2 During the stream (`error` events)

```ts
type AiStreamErrorCode =
  | 'AI_PROVIDER_UNAVAILABLE'  // proposed (CC-1)
  | 'AI_TIMEOUT'               // proposed (CC-1)
  | 'AI_CONTENT_BLOCKED'       // proposed (CC-1)
  | 'AI_OUTPUT_INVALID'        // proposed (CC-1)
  | 'INTERNAL_ERROR';
```

| Situation | `code` | `retryable` | User-facing `message` |
|---|---|---|---|
| Provider unreachable, 5xx, overloaded, or provider-side rate limit | `AI_PROVIDER_UNAVAILABLE` | true | "The AI service is not responding right now. Please try again in a minute." |
| Provider rejected the credentials or model (configuration error; logged at ERROR, alert operators) | `AI_PROVIDER_UNAVAILABLE` | false | "The AI assistant is not working right now. Please tell your administrator." |
| Generation or idle timeout (§6.2) | `AI_TIMEOUT` | true | "The answer took too long. Try a shorter or simpler request." |
| Provider safety system declined the request or the output | `AI_CONTENT_BLOCKED` | false | "The assistant can't help with this request. Try rephrasing it." |
| Model produced neither usable text nor a valid proposal, including a reply that stopped at the token limit with neither (revision 5) | `AI_OUTPUT_INVALID` | true | "The assistant's answer couldn't be used. Please try again." |
| Anything else | `INTERNAL_ERROR` | true | "Something went wrong. Please try again." |

Rules for errors:
- The `message` is always one of the fixed strings above. Provider error text, stack traces and prompts are never sent to the client. They are logged with the `requestId`.
- The server does not retry inside a stream after it has sent any `delta`. Before the first `delta` it may retry the provider call once for `AI_PROVIDER_UNAVAILABLE` with `retryable: true`.
- The ASSISTANT message is stored with status `FAILED`, its partial content, `error` and usage.
- `MAX_TOKENS` is not an error when the reply has some content. It ends with `done` and `finishReason: "MAX_TOKENS"`, and the panel shows "The answer was cut short."

## 11. Rate limits and quotas

All limits are per user, configured through environment variables with non-secret defaults in `application.yml`, and enforced in the `ai` module. Values are starting points for the Architect to confirm. The cost implications are in `provider-recommendation.md` §4.

| Limit | Env var | Default | Counted on | Window | `limit` value |
|---|---|---|---|---|---|
| Messages per minute | `AI_RATE_LIMIT_PER_MINUTE` | 10 | accepted `POST …/messages` (passed §2.3) | sliding 60 s | `REQUESTS_PER_MINUTE` |
| Concurrent streams | `AI_MAX_CONCURRENT_STREAMS` | 2 | open streams | instantaneous | `CONCURRENT_STREAMS` |
| Daily tokens | `AI_DAILY_TOKEN_QUOTA` | 300,000 | input + output tokens | UTC day | `DAILY_TOKENS` |
| Service daily tokens (optional; unset means no cap) | `AI_SERVICE_DAILY_TOKEN_QUOTA` | unset | all users' tokens | UTC day | `SERVICE_DAILY_TOKENS` |
| Conversations created | `AI_CONVERSATIONS_PER_HOUR` | 30 | `POST /ai/conversations` | sliding 60 min | `CONVERSATIONS_PER_HOUR` |
| Output tokens per reply | `AI_MAX_OUTPUT_TOKENS` | 4,000 | per reply | — | ends with `finishReason: MAX_TOKENS` |

### 11.1 Quota semantics

- Usage is recorded in `ai_usage_daily` when each reply ends (complete, failed or cancelled), using provider-reported tokens or the estimate in §6.1.
- Usage rows are independent of conversations. Deleting a conversation (§4.5) or the retention purge never changes them (revision 4, CR-A6-7).
- The daily check happens before the stream: the request is refused if `dailyTokensUsed >= AI_DAILY_TOKEN_QUOTA`. A reply that has started is never cut off for quota. Up to `AI_MAX_CONCURRENT_STREAMS` replies (default 2) can pass the pre-stream check at the same time, so a user can exceed the quota by at most that many replies' tokens, each bounded by the context caps plus `AI_MAX_OUTPUT_TOKENS` (revision 3, R3). This is intentional, so answers are not truncated mid-sentence.
- `done.quota` reports the updated usage, so the panel can show "x% of today's AI use" without an extra endpoint.
- The day is the UTC calendar day, matching `usage_date`. The panel shows the reset time in the user's local time.

### 11.2 Provider limits

The provider's own rate limits are an operator concern. Hitting them yields `AI_PROVIDER_UNAVAILABLE` (retryable) inside the stream, not `429`, because `429 RATE_LIMITED` always means the user's own limit.

### 11.3 Implementation note

v1 runs as a single backend instance (ADR-001). In-memory counters for the per-minute and concurrency limits are acceptable, and the limitation is documented in the backend module. Daily usage is persisted with an `INSERT … ON CONFLICT … DO UPDATE` upsert on `ai_usage_daily`. The concurrency slot is released in a `finally` block on every path, including cancellation and errors. One stream per conversation is also enforced in the database (§6.3). See §15 Q6.

### 11.4 Conversation size

A conversation holds at most 100 messages (50 exchanges). The 101st `POST` returns `409 CONFLICT` with `reason: "CONVERSATION_FULL"`. This bounds `GET /ai/conversations/{id}` without message pagination.

## 12. Persistence

### 12.1 Mapping to `database-design.md` §3.5

| DTO field | Column |
|---|---|
| `AiConversation.id`, `title`, `boardId`, `lessonId`, `createdAt`, `updatedAt` | `ai_conversation.*` |
| `messageCount` | `count(*)` of `ai_message`, or a maintained counter (Agent 3's choice) |
| `AiMessage.role`, `status`, `createdAt` | `ai_message.*` |
| `AiMessage.content` | `ai_message.content` (`jsonb`, the `AiContentBlock[]` array exactly as in the DTO) |
| `AiMessage.usage` | `ai_message.input_tokens`, `output_tokens` |
| Provider and model per reply | `ai_message.provider`, `model` (not exposed in the DTO) |
| `AiMessage.intent`, `context`, `error` | **new columns, CC-6** |

### 12.2 Column, constraint and index additions (CC-6, approved with amendments)

- `ai_message.intent varchar(30) NULL` with a `CHECK` on the nine values (§3.1; CC-6 (c)).
- `ai_message.context jsonb NULL` holding the `AiContext` of USER messages.
- `ai_message.error_code varchar(50) NULL`.
- `ai_message.finish_reason varchar(20) NULL`.
- `ai_message.context_revision bigint NULL`.
- `ai_conversation.owner_id` FK → `app_user(id)` (already implied by "id, owner_id"), `lesson_id` FK → `lesson(id) ON DELETE SET NULL`. Cross-module FKs are for integrity only (module-boundaries §4).
- The §4.5 hard delete removes the conversation's messages with it (CC-4). Whether that is a cascading FK or an explicit delete is Agent 3's implementation choice. `ai_usage_daily` has no FK to `ai_conversation` or `ai_message` and the delete does not touch it (revision 4, CR-A6-7).
- Indexes: `ix_ai_conversation_owner_updated (owner_id, updated_at DESC)`, `ix_ai_conversation_owner_board (owner_id, board_id)`, `ix_ai_message_conversation_created (conversation_id, created_at)`.
- **(d)** Partial unique index `ux_ai_message_one_streaming (conversation_id) WHERE status = 'STREAMING'`. It enforces one stream per conversation (§6.3), serves the §6.1 startup and scheduled cleanup query, and keeps `CONVERSATION_FULL` race-free.
- **(e)** Index on `ai_usage_daily (usage_date)` for the optional service-wide quota (§11).
- **(a), (f)** The migration is `V007`, after curriculum (A3-T5), because of the `lesson` FK. Numbers are assigned in merge order (database design §4).

### 12.3 Board and lesson deletion

Boards are soft-deleted, so `ON DELETE SET NULL` never fires for them. The `ai` module listens for `BoardDeleted` and sets `board_id = NULL` on the owner's conversations for that board. Those conversations stay readable and become read-only (`409 BOARD_UNAVAILABLE` on new messages). The `BoardDeleted` listener is a synchronous `@EventListener` in the publishing transaction for v1 (§15 Q11); a durable `@ApplicationModuleListener` is deferred until a second asynchronous consumer exists. Lessons are hard-deleted, so the FK `ON DELETE SET NULL` handles them. **Courses are soft-deleted**, so that FK does not fire for lessons of a deleted course. Instead, a lesson whose course is soft-deleted is treated as not found: a request naming it returns `404`, and context assembly omits it (revision 3, R4; CC-6 (b)). A message that references a missing lesson in its stored `context` keeps the stale ID; it is history, not a live link.

## 13. Configuration summary

Full details are in `provider-recommendation.md` §2. Provider candidates are compared, with no default, in `provider-comparison.md` (A6-T5). All of these are environment variables. `.env.example` lists them with placeholder values only. No secret has a default.

| Variable | Secret | Default | Purpose |
|---|---|---|---|
| `AI_PROVIDER` | no | unset (AI disabled) | Identifier of the server-side provider adapter, chosen by the operator. No provider is a default (ADR-009, CR-AR-4) |
| `AI_MODEL` | no | unset (AI disabled) | Provider model ID |
| `AI_API_KEY` | **yes** | none, ever | Provider credential |
| `AI_MAX_OUTPUT_TOKENS` | no | 4000 | §11 |
| `AI_RATE_LIMIT_PER_MINUTE` | no | 10 | §11 |
| `AI_MAX_CONCURRENT_STREAMS` | no | 2 | §6.3 |
| `AI_DAILY_TOKEN_QUOTA` | no | 300000 | §11 |
| `AI_SERVICE_DAILY_TOKEN_QUOTA` | no | unset | §11 |
| `AI_CONVERSATIONS_PER_HOUR` | no | 30 | §11 |
| `AI_REQUEST_TIMEOUT_SECONDS` | no | 120 | §6.2 |
| `AI_PROVIDER_IDLE_TIMEOUT_SECONDS` | no | 30 | §6.2 |
| `AI_CONVERSATION_RETENTION_DAYS` | no | unset (no purge) | §4.5 (CC-4, optional) |

The Spring setting `spring.mvc.async.request-timeout` must be greater than `AI_REQUEST_TIMEOUT_SECONDS` (about 150 s for the 120 s default), so the server can always send its own terminal event (§6.2, §15 Q1).

## 14. Contract changes and decisions

Decisions recorded by the Architect on 2026-11-22 in `docs/agent-tasks/change-requests.md` (R8). An approved entry takes effect only when the affected contract document is updated through a `contract-change` PR.

| ID | Decision | Where revisions 3 and 4 apply it |
|---|---|---|
| CC-1 | Approved | §10.2 |
| CC-2 | Approved with amendments: members defined once in API §1 for all endpoints; `ApiError` exposes them | §10.1 |
| CC-3 | Approved | §7.1 |
| CC-4 | Approved with amendments: exempt from the feature gate; `409 STREAM_IN_PROGRESS` while streaming; required before `features.ai` is `true` in a shared environment | §2.2, §2.3, §4.5, §13 |
| CC-5 | Deferred | — |
| CC-6 | Approved with amendments (a) to (f) | §6.3, §11.3, §12.2, §12.3 |
| CC-7 | Deferred | — |
| CC-8 | Deferred; fallback if the §15 Q1 proxy check fails | §2.2, §6.1 |
| CC-9 | Deferred | — |
| CC-10 | Deferred; needs a privacy review | §8.4 |
| CR-A3-1 | Approved, pending Agent 3's confirmation: `CSRF_INVALID` | §10.1 |
| CR-A3-2 | Approved (revised): explicit slug per code in API §1 | §10.1 |
| R1 to R8 | Required amendments | See the revision 3 note at the top |
| CR-A6-6 | Approved (revision 4): `GET /ai/conversations` is exempt from the feature gate | §2.2, §2.3, §4.2 |
| CR-A6-7 | Approved (revision 4): conversation deletion keeps `ai_usage_daily` rows | §4.5, §11.1, §12.2 |
| CR-A6-8 | Approved for A3-T7: a backend test asserts `ownerId` and `requestId` on stream-thread logs and persistence | Backend test requirement; no contract text change |
| CR-AR-4 | Approved (ADR-009): the contract stays provider-independent; the provider comparison (A6-T5) comes before any recommendation | §2.2, §13 |

The original proposals, for reference:

| ID | Change | Affects | Need |
|---|---|---|---|
| CC-1 | Add stable error codes `AI_PROVIDER_UNAVAILABLE`, `AI_TIMEOUT`, `AI_CONTENT_BLOCKED`, `AI_OUTPUT_INVALID`. They are used only in stream `error` events. Without them every provider failure would be `INTERNAL_ERROR`, and the panel could not give useful advice. | API §1 code list | **Required** |
| CC-2 | Problem-details extension members: `limit`, `retryAfterSeconds` and `resetsAt` on `429`; `reason` on `409`. Plus `Retry-After` on every `429` (also useful for the login `429` in §3). | API §1 | **Required** |
| CC-3 | `CanvasProposal` gains `boardId`, `pageId` and `baseRevision` in addition to §8's `{ id, summary, operations }`. They let the client reject proposals for the wrong board or page and warn when the board has changed. The change is additive. | API §8, later `@cat/contracts` | **Required** |
| CC-4 | `DELETE /api/v1/ai/conversations/{id}` → `204`, a hard delete of the conversation and messages. Teachers should be able to remove what they sent to an AI. Plus an optional retention setting `AI_CONVERSATION_RETENTION_DAYS` for a purge job. | API §8 shape, DB | Recommended before the AI feature is enabled in production |
| CC-5 | `capabilities.limits` gains `aiMaxMessageChars: 4000` and `aiMaxSelectionElements: 200`, so the composer can validate before sending. | API §2 | Optional |
| CC-6 | Database §3.5 column, FK and index additions in §12.2. | Database §3.5 | **Required** |
| CC-7 | Canvas schema clarifications: (a) define `x` and `y` for a `group` element (for example, the top-left of the members' union bounds) before AI may emit groups; (b) when `teaching-tools/math` is approved, decide whether it joins the AI allow-list. No change is needed for v1. | Canvas schema §4.6, §4.7 | Later |
| CC-8 | Fallback only if Agent 3 finds disconnect detection unreliable behind the production proxy: `POST /api/v1/ai/conversations/{id}/messages/{messageId}/cancel` → `202`. The client would call it in addition to aborting. | API §8 shape | Only if Q1 is answered "no" |
| CC-9 | Later: recording proposal outcomes (accepted, rejected, partial) for evaluation and history, and model-based summarisation of long history. | API §8 | Later (A6-T3 or after) |
| CC-10 | Later: summarising imported documents. Needs PDF text extraction (after A5-T3) and an amendment to §8.6, which today excludes PDF text from prompts for privacy and cost reasons. Until then `SUMMARIZE` covers board text and pasted text only (§8.4). | API §8, §8.6, `asset` module | Later (revision 2) |

## 15. Questions for Agent 3: answered

Agent 3 answered all 14 on 2026-11-22: 9 confirmed, 5 amended, 0 blockers (recorded in `docs/agent-tasks/change-requests.md`). The acceptance criterion "Agent 3 confirms the contract is implementable with no open questions" is **met**, subject to the Q1 proxy gate.

| # | Question (short) | Answer | Contract effect |
|---|---|---|---|
| Q1 | Disconnect detection within one heartbeat, locally and behind the proxy | Confirmed: `SseEmitter`, write errors, `onError`/`onCompletion`; heartbeat is the detection bound. Behind the proxy: **unverified**, no production proxy config yet | Enablement gate in §2.2 and §6.1; async timeout note in §13; CC-8 stays the fallback |
| Q2 | Long requests with Spring Session JDBC and the filters | **Amended**: sessions are safe (12 h timeout, no buffering filters), but the security context and MDC `requestId` are thread-local | §6.4 |
| Q3 | `board.api` read of the current document and revision | **Amended**: `BoardDocumentQuery.findCurrent(boardId, ownerId)` → `Optional<CurrentDocument(JsonNode, long revision)>` (Jackson 3), built in A3-T3 | Backend internal; no DTO change |
| Q4 | `curriculum.api` lesson context | Confirmed, including the soft-deleted-course rule; A3-T5 | §8.2, §12.3 (R4) |
| Q5 | Single-element JSON Schema validation and invariants | **Amended**: after AR-T2 `$defs/Element`; a Jackson 3 validator or re-parse; invariant 4 added for base document plus proposal | Backend internal; validator choice recorded in the A3-T3 PR |
| Q6 | In-memory limiter | Confirmed; limitation documented; upsert with `ON CONFLICT`; slot released in `finally` | §11.3 |
| Q7 | Fractional-index port | Confirmed | — |
| Q8 | Usage for aborted streams | Confirmed; provider-dependent until ADR-009 | §6.1 estimate stays |
| Q9 | Approximate bounds for fallback placement | Confirmed; strokes and lines from points, others from width and height, groups skipped | — |
| Q10 | Compression and proxy buffering | Confirmed; compression off, `no-cache`, `X-Accel-Buffering: no`; proxy config arrives with the production proxy | Part of the Q1 gate |
| Q11 | `BoardDeleted` listener | **Amended**: synchronous `@EventListener` in the same transaction for v1; durable listener deferred | §12.3 |
| Q12 | CSRF `403` code | **Amended**: `CSRF_INVALID`; slugs are explicit, not kebab-case of the code | §10.1 (R6, CR-A3-1, CR-A3-2) |
| Q13 | Stale `STREAMING` cleanup | Confirmed: startup runner plus `@Scheduled` every 10 minutes, idempotent conditional `UPDATE` | §12.2 (d) index serves it |
| Q14 | Test-profile stub provider | Confirmed: `@Profile("test")`; startup fails fast if `stub` is configured outside the test profile | — |

## 16. Known gaps and follow-ups

- Vision (reading ink, images and PDF pages) is out of scope for v1. The assistant is told such content exists and is unreadable.
- `LESSON_NOTES` cannot save into the lesson in v1. "Copy" only.
- While AI is disabled, teachers can list conversations (summaries only) and delete them, but cannot read message content (§2.2). Revision 4 closes the revision 3 gap.
- AI stays disabled in shared environments until the §2.2 gates are met.
- `SUMMARIZE` cannot read imported PDFs or images (CC-10). Worksheets cannot be printed or exported as files in v1. Tables are grids of shapes, not a table element (§9.9).
- No resumable streams. A dropped connection means retrying the message.
- The v1 server emits only `insert` operations (§7.2).
- The exact system prompts, the canvas tool schema and the provider adapter are backend internals for A3-T7. Their behaviour is covered by the evaluation set in `provider-recommendation.md` §7. No provider is chosen yet (ADR-009, A6-T5).

## 17. Fixture index (for A6-T0)

| Fixture | Section | Valid |
|---|---|---|
| `create-conversation.request`, `create-conversation.response` | §4.1 | yes |
| `list-conversations.response` | §4.2 | yes |
| `get-conversation.response` | §4.3 | yes |
| `post-message.request.{worked-example, explain, practice-questions, lesson-notes, general}` | §4.4 | yes |
| `post-message.request.{summarize, worksheet, mind-map, table}` | §9.6–§9.9 | yes |
| `post-message.request.invalid.question-count-wrong-intent` → `400` / client validation error | §9.10 | no |
| `event.delta`, `event.done`, `event.error` (and `event.proposal`, defined by reference) | §5.4 | yes |
| `stream.worked-example`, `stream.provider-error`, `stream.unknown-event-and-multiline` | §5.5 | yes |
| `stream.invalid.delta-missing-text` → `PROTOCOL_ERROR`; `stream.invalid.truncated` → `STREAM_INTERRUPTED` | §5.5 | no |
| `proposal.worked-example`, `proposal.practice-questions`, `proposal.update-delete` | §7.7 | yes |
| `proposal.mind-map`, `proposal.table` | §9.8, §9.9 | yes |
| `proposal.invalid.{bad-colour, patch-changes-type, page-mismatch, disallowed-type}` | §7.7 | no |
| `problem.{rate-limited.daily, rate-limited.per-minute, feature-disabled, conflict.stream-in-progress, validation.selection, not-found}` | §10.1 | yes |
| `problem.conflict.delete-streaming` | §4.5 | yes |

The base document for validating proposals is the canvas schema §7 example (board `…9e01`, page `…9e02`, stroke `…9e10` at index `a0`), plus a second page `…9e03` and a text element `…9e11` on page `…9e02` at index `a1`, `x: 120`, `y: 200`, with text "3/4 + 1/8". A6-T0 builds this document as a fixture.
