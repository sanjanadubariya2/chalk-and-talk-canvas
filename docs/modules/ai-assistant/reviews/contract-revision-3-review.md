# Review: AI contract proposal revision 3

Reviewer: Agent 6 (author's self-review, for the Architect) · Date: 2026-11-22
Document: `docs/api-contracts/ai/ai-contract-proposal.md`, revision 3
Inputs: `docs/agent-tasks/change-requests.md` on `main` at `129c4c9` (review decisions and Agent 3's Q1 to Q14 answers)

**Verdict: ready for the Architect's approval decision.** Every recorded decision is applied, no superseded wording remains, and the fixtures still validate. Revision 3 adds **no new contract amendment**. The findings below are raised for the Architect to decide through the change-request process. None of them has been written into the contract as a rule.

This is an author's self-review. Approval remains the Architect's decision. Agent 3 should confirm the §6.4 wording and the §12.2 list in the A3-T7 PR.

## 1. Traceability: every decision → revision 3

Each row was checked mechanically by searching the document for the applied wording (22 checks, all pass) and for the removed wording (7 checks, all pass).

| Decision | Applied in | Check |
|---|---|---|
| R1 one proposal block per message | §7.1, §7.5 rule 8 | pass; the client enforces it (`MAX_PROPOSALS_PER_MESSAGE`) |
| R2 `DELETE` exempt from the feature gate | §2.2, §2.3 step 3 | pass |
| R3 quota overshoot bound by `AI_MAX_CONCURRENT_STREAMS` | §11.1 | pass |
| R4 lessons of a soft-deleted course are not found | §8.2, §10.1, §12.3 | pass |
| R5 when a reply may have no proposal | §9.10 | pass; the client never requires one |
| R6 / CR-A3-1 `CSRF_INVALID` | §10.1 | pass; mapped in `problemToFailure` |
| R7 canvas invariant 2 in the engine transaction | §7.5 rule 7 | pass; part of CR-A6-3 for Agent 2 |
| R8 endpoint list and decisions | §1, §14 | pass |
| CC-2 members defined globally in API §1 | §10.1 | pass |
| CC-4 (a), (b), (c), retention | §2.2, §4.5, §13, fixture `problem.conflict.delete-streaming` | pass |
| CC-6 (a) to (f) | §6.3, §11.3, §12.2, §12.3 | pass |
| CR-A3-2 explicit problem `type` slugs | §10.1 | pass |
| Q1 proxy gate, async timeout | §2.2, §6.1, §13 | pass |
| Q2 context capture across threads | §6.4 (new) | pass |
| Q3, Q5 backend internals | §15 (recorded, no DTO change) | pass |
| Q6 limiter, upsert, `finally` | §11.3 | pass |
| Q11 synchronous `BoardDeleted` listener | §12.3 | pass |
| Q12 | §10.1, §15 | pass |
| Q4, Q7 to Q10, Q13, Q14 (confirmed) | §15 | pass |
| Deferred CC-5, CC-7, CC-8, CC-9, CC-10 | §14 | unchanged, marked deferred |

## 2. Consistency checks

| Check | Result |
|---|---|
| Removed: "at most 3 proposal blocks", "**every** … endpoint" gate, "Spring Security default", "proposed in CC-2", "Open questions for Agent 3", "one reply's tokens", "No conversation deletion until CC-4" | none remain |
| Fixtures: 39 in total, including 7 invalid ones; all extract and validate in `@cat/ai-assistant` tests | 139 tests pass |
| Frontend draft mirrors revision 3 (`schemas.ts`, `errors.ts`, client `deleteConversation`) | yes |
| Revision 3 changes nothing outside `docs/api-contracts/ai/**` | yes |

## 3. Findings for the Architect (not applied; each needs a decision)

| # | Finding | Why it matters | Suggested route |
|---|---|---|---|
| F1 | While `features.ai` is `false`, `GET /ai/conversations` is gated but `DELETE` is not. A teacher therefore cannot **find** conversations to delete while AI is off, which weakens the purpose of CC-4 (a). | Privacy: "remove what was sent" should not depend on AI being on. | Decide whether the list endpoint (summaries only) is also exempt. This would be a new CR; I have **not** added it. Recorded as a known gap in §16. |
| F2 | It is not stated whether deleting a conversation also removes its contribution to `ai_usage_daily`. | The quota could be reset by deleting conversations if usage were removed with them. | Confirm that usage rows are kept. They contain no content. |
| F3 | CC-1, CC-2, CR-A3-1 and CR-A3-2 change **API §1**, and CC-6 changes **database design §3.5**. Both documents are Architect-owned, and this proposal cannot edit them. | Revision 3 is only consistent once those documents follow. | A `contract-change` PR for API §1, §8 (merging this proposal) and DB §3.5. |
| F4 | CR-A3-1 is still recorded as "pending Agent 3's confirmation", but Agent 3's Q12 answer endorses `CSRF_INVALID`. | Status bookkeeping. | Mark CR-A3-1 as confirmed. |
| F5 | CR-A3-3 (`405`, `422`, `428` codes) is open. The AI endpoints do not produce them, so revision 3 is unaffected. | None for AI. | Decide in the A3-T1 review. |
| F6 | §6.4 is normative for the backend but cannot be checked by client tests. | Regression risk in A3-T7. | Ask Agent 3 for a backend test that asserts `ownerId` and `requestId` on stream-thread log lines and persistence. |

## 4. Gates that remain (unchanged by this review)

- `features.ai` stays `false` in every shared environment until `DELETE` is implemented (CC-4 (c)) **and** disconnect detection and provider cancellation are verified behind the production proxy (Q1). CC-8 is the fallback.
- A3-T7 does not start until the Architect approves the contract and ADR-009 is decided.
