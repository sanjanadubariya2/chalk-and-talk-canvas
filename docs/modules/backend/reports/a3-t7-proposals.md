# A3-T7 part 2 report: AI canvas proposals (AI contract §7)

Branch `agent-3/a3-t7-proposals`. It is stacked on `agent-3/a3-t7-ai` (PR #113), so once #113 merges the diff contains only this work. Pushed. Not merged.
Every result below is **agent-reported**: Agent 3 ran it and the Architect has not yet verified it.

## What changed

- **Provider port (`AiProvider`).**
  - `Request.proposalTool` is the one tool the adapter offers to the model: name, description and JSON Schema. It is `null` for intents that allow no proposal (§9.10).
  - `Sink.proposal(arguments)` passes each tool call's arguments through unchanged.
- **`LayoutTools`.** One JSON Schema per intent, offered to the provider and enforced on the reply.
  - **Stack** (`WORKED_EXAMPLE`, `PRACTICE_QUESTIONS`, `WORKSHEET`, `GENERAL`): headings, paragraphs, numbered steps or questions, and section titles. Practice questions and worksheets get no step or highlight kind, and there is no kind for answers.
  - **Mind map** (`MIND_MAP`).
  - **Table** (`TABLE`).
  - `Instructions` tells the model when to call the tool, and that answers never go on the board.
- **`ProposalBuilder`.** Turns one tool call into a `CanvasProposal` or rejects it:
  - strict parsing, then the tool's schema;
  - layout by the server under §7.3 rules 1 to 8: IDs, fractional-index keys (new `FractionalIndex` port), placement, defaults, palette, typography and plain text;
  - validation under rule 9 and the client's §7.5 insert rules: allow-list, page, lock, group, coordinates, operation cap, 256 KiB.
  - It also runs the **save validation** of the base document plus the proposal, through the new `board.api.CanvasDocumentCheck` (backed by the existing `CanvasDocumentValidator`, which gained a non-throwing `violations()`).
- **`AiStreamer`.**
  - Content is now a list of blocks. A valid proposal becomes the next block and a `proposal` event; later text opens a new text block, so `blockIndex` matches `content[k]`.
  - The following are discarded and counted in `done.proposalsRejected`: invalid calls, a second proposal, a call for an intent without proposals, and a missing required proposal on a normal end.
  - A reply with no text and no valid proposal is `AI_OUTPUT_INVALID`.
  - A proposal that was queued but not sent before cancellation is dropped.
  - The retry before the first event happens only while nothing has been sent or rejected.
- **The board is never written.** The teacher applies proposals on the client (§7.5).
- **`StubAiProvider`** (test sources, `test` profile only) can script tool calls: `Script.of("text", Script.tool(json))`.

## Tests

- **`FractionalIndexTest` (4):** keys match `fractional-indexing`, they increase as plain strings, and invalid keys are rejected.
- **`ProposalBuilderTest` (15 after the review fixes):**
  - worked example: text, the highlight box, runs, defaults, UUID v7 IDs and indexes;
  - placement, right of the selection, below the page, and an empty page;
  - light and dark palette;
  - plain text with control characters removed;
  - numbered questions;
  - mind map, and table;
  - rejections: not JSON, duplicate keys, trailing content, unknown property, kind or highlight not offered, intents without proposals, schema limits, a blank summary, a table row width mismatch;
  - a failing document check;
  - tool offered only to proposal intents.
- **`AiConversationTest` (8 new):**
  - stream order, `blockIndex`, stored content equal to the events, and the board unchanged;
  - the proposal applied the way the client applies it and saved through `PUT /boards/{id}/document`, which passes the real validation;
  - invalid and surplus proposals counted;
  - a missing required proposal counted, while `GENERAL` does not count one;
  - `EXPLAIN` not offered the tool, with any call discarded;
  - an invalid-only reply is `AI_OUTPUT_INVALID`;
  - a proposal-only reply placed right of the selection;
  - mind map and table passing the canvas validation.

## Review fixes (Agent 6 review of #124; decisions in contract PR #121, API §8 "Clarifications from the #124 review")

1. **Table title width.** `max(table width, 200)` is now the contract. No change.
2. **`done.proposalsRejected`.** The counting is now the contract. No change.
3. **Index keys.** New keys go above the page's highest *valid* fractional-index key, and invalid keys are ignored. Before, an invalid highest key rejected the proposal. Test: `ProposalBuilderTest.invalidIndexKeysOnThePageAreIgnored`.
4. **Text colour (§7.3 rule 6).**
   - `Layout.textColourOn(fill)` picks whichever of `#FFFFFF` and `#1A1A1A` has the higher WCAG contrast ratio, replacing the luminance threshold of 0.5. `#A0A0A0` gives `#1A1A1A`.
   - The palette (text, accent and fill) is chosen by it from the page background.
   - Each palette's fill takes the palette's text colour under the same rule.
   - Canvas v1 shape labels carry no colour of their own, so the renderer colours a label on a filled shape. The server only guarantees that its fills pair with its text colour under this rule.
   - Test: `ProposalBuilderTest.textIsWhicheverOfWhiteAndNearBlackContrastsMoreWithTheFill`.
5. **Empty text.** A text element, list item or mind-map label that is empty after clean-up makes the proposal invalid; it is discarded and counted. Empty table cells stay allowed and get no label. Test: `ProposalBuilderTest.textThatIsEmptyAfterCleanUpInvalidatesTheProposalButEmptyCellsDoNot`.
6. **Token limit with no output.**
   - A reply that stops at the token limit with no text and no valid proposal ends with `error` `AI_OUTPUT_INVALID`, with usage recorded.
   - With any content it still ends with `done` (`MAX_TOKENS`).
   - Test: `AiConversationTest.maxTokensWithNoContentIsOutputInvalidButAnyContentEndsWithDone`.
7. **Minor (a): code points against UTF-16.**
   - Element text is now counted in code points, as JSON Schema's `maxLength` counts it. Test: `ProposalBuilderTest.elementTextIsCountedInCodePoints`.
   - The summary keeps the client's UTF-16 limit of 300 (§7.5). The tool schema's summary `maxLength` is therefore lowered to 150 code points, which is never more than 300 UTF-16 units.

## Known gaps

- **Placement is approximate.** Text heights are estimates (§15 Q9), and rotation is ignored.
- **No production provider adapter.** AI stays disabled outside tests (ADR-009).
- **The prompts and layout schemas have not been evaluated against a real model.** That evaluation happens once a provider is chosen (`provider-recommendation.md` §7).
