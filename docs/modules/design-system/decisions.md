# Design decisions log (Agent 1)

| Date | Decision | Source | Where it lives |
|---|---|---|---|
| 2026-11-22 | Product name: Chalk-and-Talk Canvas | Product owner | CR-002 for the backlog |
| 2026-11-22 | Visual direction: premium modern SaaS, clean, professional, minimal, canvas-first | Product owner | `frontend/packages/ui/src/styles/tokens.css` |
| 2026-11-22 | App themes light and dark; canvas surfaces (paper, graphite, chalkboard) chosen per page, independent of the app theme | Product owner | tokens.css, `surfaces.ts`; CR-001 |
| 2026-11-22 | Inter for UI and body, Plus Jakarta Sans for headings, self-hosted | Product owner | `frontend/packages/ui/src/fonts.css` (**superseded by ADR-015, see the 2026-11-22 (final) row**) |
| 2026-11-22 | Flat-panel layout: top navigation, left tool rail, central canvas, collapsible right sidebar, bottom page navigation; touch density | Product owner | `/dev/ui` workspace preview; A1-T4 builds the real frame |
| 2026-11-22 | Copilot is a tab in the right sidebar, beside Properties and Tools; collapsible | Product owner | Workspace preview; brief for Agent 6 (A6-T2 uses `board.sidebar.right`) |
| 2026-11-22 (later) | Slate direction approved; the prototype is the visual and interaction reference. Typography was left open at this point (**superseded the same day: decided in ADR-015**, Atkinson Hyperlegible Next and Bricolage Grotesque; see the 2026-11-22 (final) row). | Product owner | Prototype `tokens.css`; typography closed by ADR-015 |
| 2026-11-22 (later) | App appearance Light, Dark or Auto; page background (Paper, Graphite or Chalkboard × Plain, Dots, Grid, Lines or Staff) independent and changeable at any time without losing content | Product owner | Prototype `surfaces.ts`, `InkOptions.tsx` |
| 2026-11-22 (later) | Default ink adapts to the surface; changing the background never modifies existing strokes or their colours | Product owner | Ink stored as resolved hex; the picker warns about low-contrast content instead of recolouring it |
| 2026-11-22 (later) | Opt-in cursive typed text, and natural freehand handwriting kept separate from typed text; no recognition | Product owner | Prototype; schema value for cursive requested as CR-004 (approved as CR-A1-4, ADR-016) |
| 2026-11-22 (final) | Typography decided: Atkinson Hyperlegible Next (UI and body) and Bricolage Grotesque (headings), self-hosted; Inter and Plus Jakarta Sans removed | Product owner, ADR-015 | `frontend/packages/ui/src/fonts.css`, `typefaces.ts` (A1-T2 revision) |
| 2026-11-22 (final) | Handwriting fonts come from a configurable registry per locale or institution; Playpen Sans and Playwrite GB J are defaults, not a UK-only assumption | Product owner, ADR-016 | `frontend/packages/ui/src/handwriting.ts` |
| 2026-11-22 (final) | Surfaces and ink palette as data in `@cat/ui`; the engine receives only hex. Background changes never recolour; Improve visibility is optional, previewed and one undo step | Product owner, ADR-017, ADR-018 | `surfaces.ts`, `ink.ts`; plan in A2-T5, UI in A1-T11 |
| 2026-12-06 | The `/dev/ui` workspace layout preview (left tool rail) is superseded by the approved prototype layout (dock, trays, right sidebar tabs) and removed from the gallery. A1-T6 builds the production shell from the prototype | Agent 1, following master-product-definition §2 | Prototype; A1-T6 |

The earlier clickable prototype (`prototype/`) used the "Slate" direction and a chalkboard app theme. Where it differs from the table above, the table wins.
