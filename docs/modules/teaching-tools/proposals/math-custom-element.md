# Proposal: `teaching-tools/math` custom element (A4-T5)

Status: **Approved (Architect, 2026-12-07, PR #76).** The plugin is implemented against the approved plugin API. It is not offered in the shell yet (`TOOL_CATALOGUE`: `engine-only`). Owner: Agent 4.

## What it is

A typeset maths formula on the board, written in a small subset of TeX, such as `x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`. It is typeset by this package and drawn **only through `RenderContext`**:
- glyph runs with `text` (plain text in the `serif` family, drawn literally);
- fraction bars, radical signs and tall brackets with `path`.

There is no HTML, no MathML, no TeX engine (KaTeX or MathJax), no DOM and no bitmap. This meets the binding rule in plugin-api.md §1.6 without a change request. It also keeps the formula sharp at every zoom and in PNG and SVG export.

Code: `frontend/packages/teaching-tools/src/math/`.

## Data, `customVersion: 1`

This matches the §4.7 summary `{ latex, fontSize, color }`:

```ts
{
  latex: string;     // 1..500 characters, must parse (below)
  fontSize: number;  // 8..200 world units: the size the element is created at
  color: '#RRGGBB';
}
```

Validation (`MathDataSchema`, Zod `strictObject`; unknown keys are rejected): `latex` must parse with `parseMath`. A formula this version cannot read loads as a placeholder; it is not drawn wrongly.

The element box is set from the formula's measured size at `fontSize` when it is created (`createMathElement`). Resizing is `keep-aspect`: the formula is fitted, centred, into the box, and `data` does not change.

## The TeX subset (closed list)

`latex` is untrusted input (plugin-api.md §1.6). `parseMath` is a hand-written parser that accepts **only** the following. Every other command is an error with a position, so there is nothing to sanitise.

- **Characters:** letters, digits and decimals, `+ - * / = < > ( ) [ ] | , ; : . ! '` and spaces.
- **Structure:** `{…}` groups, `^` and `_` scripts, `\frac{a}{b}`, `\sqrt{x}`, `\sqrt[n]{x}`, `\left` and `\right` with `( ) [ ] | . \{ \}`.
- **Text:** `\text{…}`, `\mathrm{…}`, `\textbf{…}` and `\mathbf{…}`. The text may not contain `{`, `}` or `\`, and is drawn literally, so `\text{<b>}` shows "<b>".
- **Spacing:** `\, \: \; \! \quad \qquad`.
- **Big operators:** `\sum \prod \int`, with scripts.
- **Functions** (set upright): `\sin \cos \tan \sec \csc \cot \arcsin \arccos \arctan \sinh \cosh \tanh \log \ln \exp \lim \max \min`.
- **Symbols:**
  - Greek letters (lower case, and the upper-case letters that differ from Latin).
  - `\times \div \pm \mp \cdot`
  - `\leq \geq \neq \approx \equiv \propto \to \rightarrow \Rightarrow \leftrightarrow \in`
  - `\infty \partial \angle \triangle \degree \circ \prime \ldots \cdots`
  - `\% \{ \} \# \& \_ \$`

Not accepted, by design: macros (`\def`, `\newcommand`), `\href`, `\url`, `\style`, `\class`, `\html`, `\input`, `\includegraphics`, environments (`\begin{…}`), matrices and alignment. Lookups use `Object.hasOwn`, so names such as `\constructor` are just unknown.

**Bounds:** at most 500 characters, 500 parsed nodes and 12 levels of nesting.

## Layout

A simplified TeX box model (`layoutMath`):
- Font-wide ascent and descent, so baselines do not jump between glyphs.
- Spacing around binary operators and relations. A leading minus, or one after an operator or an opening bracket, is unary.
- Scripts at 70% size. Fraction parts at 85%, around a bar on the maths axis.
- A radical drawn as one path, with an optional index.
- `\left`/`\right` brackets drawn as paths as tall as their content.
- Scaled parts never go below 45% of the base size.

**Measuring:** glyph widths come from canvas 2D `measureText` on an `OffscreenCanvas`, using the font the renderer uses for `serif` text (`cssFont` from `@cat/canvas-engine/view`), so glyphs sit where the renderer draws them. Where there is no canvas (tests, workers), approximate serif metrics are used.

## Accessibility

`describe` gives the formula in words, for screen readers: "Maths: x equals the fraction minus b plus or minus the square root of b squared minus 4 a c, end root over 2 a, end fraction". The colour is the author's choice. The default `#111827` meets AA on white.

## Change request

**CR-A4-6 (Agent 2):** `TextStyle` has no `italic`. TeX sets variables in italic. Until `RenderContext.text` accepts `italic?: boolean`, variables are drawn upright. The layout already marks them, so turning italic on is a one-line change here.

## Editing and insertion

- `createMathElement({ id, pageId, index, centre, data })` returns a validated element sized to the formula, for `engine.commands.insertElements`. One insert is one undo step.
- Edits are `updateElements` with new `data`. Invalid data is rejected by the engine and changes nothing.
- **Edit form (`openEditor`, `src/math/editor.ts`):** a double-click, or Enter with the formula selected, opens a form panel under it.
  - Fields: LaTeX (a `<textarea>`), Size (8 to 200) and Colour.
  - The formula is redrawn as it is typed. The box is resized to the new formula at the element's current scale, keeping its top-left corner.
  - A polite live region reads the formula in words ("Maths: x squared").
  - One editing session is one undo step ("Edit formula").
  - Parser and size errors are shown beside their fields and are not written.
  - Esc (handled by the canvas) or Done closes the panel.
  - The panel uses the shared helper `src/editing/panel.ts`, which is identical in #106 and #107.
- Nothing in the shell inserts the element yet.

## Not in version 1

Matrices and `\begin{…}` environments, alignment, accents (`\hat`, `\vec`, `\bar`), `\overline`, colours inside the formula, and limits set above and below big operators (scripts sit to the right). Each would be an addition to the closed list, with tests.

## Tests

- `src/math/math.test.ts`:
  - the classroom formulas parse;
  - dangerous and unknown commands are rejected;
  - errors carry positions;
  - length, node and depth bounds hold;
  - `\text` content stays literal;
  - layout of spacing, scripts, fractions, radicals and fences, with every operation inside the box;
  - the data schema and speech.
- `src/math/math-plugin.test.ts`, through the public entry points only:
  - registration, and insert and undo;
  - unsupported commands are rejected by the engine;
  - save and load round trip;
  - drawing uses only `text` and `path`, inside the box, in the element colour;
  - the formula is fitted on resize;
  - `describe`, and the placeholder when the plugin is not registered.
