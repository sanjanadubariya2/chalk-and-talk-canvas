# Accessibility requirements and test cases: teaching tools

Status: **Draft**. Owner: Agent 4. These requirements apply to the widgets (calculators, timer, stopwatch) and the A4-T2 instruments. The widgets are built (`src/widgets/`, A4-T6 and A4-T1); which §6 cases they cover, and which need the shell, is listed in `widgets.md`. The instruments do not exist yet. The baseline is WCAG 2.2 AA (CLAUDE.md §4).

"RTL" here covers both meanings:
- **§6** lists the React Testing Library cases the task files require.
- **§5** covers right-to-left locales.

**Dependencies:**
- **Agent 1 (`@cat/ui`, A1-T2):** button, toggle, panel, live-region and focus primitives. This package will not build its own; if a primitive is missing it will be requested.
- **Agent 2 (A2-T3):** overlay focus and keyboard routing for on-canvas instruments.

## 1. Keyboard-only interaction

The key bindings below are already implemented and tested in the engine (`basicKeyToAction`, `scientificKeyToAction`, `nudgePose`). Widgets must call `preventDefault()` only when a mapping returns non-null, so Tab, Shift+Tab and browser or OS shortcuts keep working.

| Tool | Keys |
|---|---|
| Basic calculator | `0–9` · `.` or `,` decimal · `+ − * /` and `x` · `Enter` or `=` equals · `%` · `F9` ± · `Backspace` removes the previous input. No key clears; use the AC/C controls (ADR-014) |
| Scientific calculator | Printable expression characters are typed into the expression · `Enter` or `=` evaluates · `Backspace` removes the previous input. No key clears; use the C control (ADR-014) |
| Teaching-tools panel | `Escape` closes the panel when no active modal or interaction needs it (`isPanelDismissKey`, ADR-014) |
| Stopwatch and timer | Native buttons (`Space`/`Enter`). The duration field accepts typed durations (`parseDuration`: `90`, `5:00`, `1m30s`) |
| Instruments (A4-T2) | Arrows move 1 unit (Shift: 10) · `[` `]` rotate 1° (Shift: snap to the next 15°) · a key to switch the active handle (proposed `R` for rotate or the pivot); final binding to agree with Agent 2 |

Requirements:
- **K1.** Every function reachable by pointer is reachable by keyboard. This includes calculator function keys, memory keys, the DEG/RAD toggle, timer presets, and instrument move, rotate and "draw along".
- **K2.** No keyboard trap. Tab always leaves a widget. Widgets are non-modal panels.
- **K3.** Physical keys work while focus is anywhere inside the widget, not only on the display.
- **K4.** `Space` is never consumed by the calculator key mapping, so it still activates the focused button. This is already true: the scientific mapping excludes Space.
- **K5.** Instrument keyboard control needs no pointer for any measurement. Readings are reachable and announced (§2).

## 2. Screen readers

- **S1.** Every button has an accessible name in words, not glyphs:
  - `×` "times", `÷` "divided by", `−` "minus"
  - `±` "change sign", `√` "square root", `xʸ` "power"
  - `n!` "factorial", `π` "pi"
  - `CE` "clear entry", `AC` "all clear"
  - `M+` "add to memory", `MR` "memory recall"
- **S2.** The calculator result is in an `aria-live="polite"`, `aria-atomic="true"` region. It is updated on `=` and after an operator completes a chain, not on every digit; typed digits are already echoed by the focused field.
- **S3.** Errors (`CalcError.message`) are announced through the same polite region. The expression field gets `aria-invalid="true"` and `aria-describedby`, pointing to the message.
- **S4.** The angle mode is a toggle with `aria-pressed`, or a radio group labelled "Angle unit" with "Degrees" and "Radians".
- **S5.** Timers do **not** announce every second. They announce:
  - start, pause and reset
  - each whole minute remaining
  - 30 s and 10 s left
  - "Time's up" once, driven by `tickCountdown(...).justFinished`, via `role="alert"`

  The wording comes from `describeDuration` ("5 minutes 30 seconds").
- **S6.** The stopwatch announces elapsed time on pause and on each lap, not continuously.
- **S7.** Instruments use `role="group"` with `aria-roledescription` ("ruler", "protractor", "compass") and a label that includes the current reading. Examples: "Ruler, 12.4 centimetres, rotated 30 degrees"; "Protractor reading 47 degrees, inner scale 133". Readings are announced with a polite live region, debounced to at most one every 500 ms while dragging.
- **S8.** The audible timer alert is opt-in and starts only after a user gesture. A visual and announced alert is always given, so sound is never the only signal (WCAG 1.4.1 / 1.3.3).

## 3. Focus management

- **F1.** Opening a tool from the toolbar moves focus to the tool's primary control: the calculator's input or display, the timer's start button, or the instrument itself.
- **F2.** Closing a tool returns focus to the control that opened it.
- **F3. (Decided, ADR-014.)** `Escape` closes the teaching-tools panel when no active modal or in-progress interaction (open menu, drag) needs it, and focus then returns per F2. `Escape` never clears or alters a calculation. Clearing happens only through the explicit AC/C controls. The engine leaves Escape unmapped in both calculators (tested). The panel primitive itself comes from Agent 1 (`@cat/ui`).
- **F4.** Focus is always visible (`@cat/ui` focus ring) and never obscured by the panel or canvas overlays (WCAG 2.4.11).
- **F5.** Keypad buttons are in the tab sequence in visual reading order. Arrow-key roving within the keypad is optional and must not replace Tab.
- **F6.** After `clear` or an error, focus stays where it was. The engine state changes; focus does not jump.

## 4. Pointer and touch

- **P1.** Targets are at least 44×44 CSS px. This exceeds WCAG 2.5.8's 24 px minimum, for classroom touchscreens.
- **P2.** Instrument gestures use the engine functions `dragPose`, `rotatePose` and `twoPointerPose`. A single-pointer alternative to every multi-touch gesture exists (WCAG 2.5.1): the rotate handle and keys.
- **P3.** Actions fire on pointer up, so they can be cancelled by moving off the target (WCAG 2.5.2).

## 5. Right-to-left locales

- **R1.** Panel chrome mirrors with logical CSS properties (`inline-start` / `inline-end`) from `@cat/ui`.
- **R2.** Mathematical content stays left-to-right inside an isolated run (`dir="ltr"` with `unicode-bidi: isolate`, or `<bdi>`):
  - calculator expressions and results
  - timer digits
  - ruler, protractor and number-line labels
- **R3.** The calculator keypad keeps the conventional left-to-right digit layout in all locales.
- **R4. (Decided, ADR-013.)** Mathematical values (number lines, rulers, axes, protractor scales) always increase left to right, including in RTL locales. RTL changes layout and text direction only. The number-line data format has no direction field (CR-004 draft, tested).
- **R5.** Keyboard input from Arabic and Persian layouts already works in the engine. Arabic-Indic and Extended Arabic-Indic digits and `٫` are accepted (`normalizeKey`, tested in `keymap-i18n.test.ts`). Localised digit display is a later decision for Wave 3.

## 6. Test cases (React Testing Library and axe), to implement with the widgets

IDs are stable; reference them in PRs.

| ID | Widget | Case | Type |
|---|---|---|---|
| A11Y-CALC-01 | Basic calc | Type `12+3=` on the keyboard only; the live region reads "15" | RTL |
| A11Y-CALC-02 | Basic calc | Every button has a word name (S1); queries use `getByRole('button', { name: 'times' })` | RTL |
| A11Y-CALC-03 | Basic calc | `5/0=` announces "Cannot divide by zero" | RTL |
| A11Y-CALC-04 | Both | Tab moves through every control and out of the widget; no trap | RTL |
| A11Y-CALC-05 | Both | Space on a focused button activates it and does not type | RTL |
| A11Y-CALC-06 | Both | Ctrl+C and Ctrl+V are not intercepted | RTL |
| A11Y-CALC-07 | Both | With `12+3` entered, `Escape` closes the panel; on reopening the calculation is intact (ADR-014) | RTL |
| A11Y-CALC-08 | Both | `Escape` while a menu or modal inside the panel is open closes that first, not the panel | RTL |
| A11Y-SCI-01 | Scientific | Type `sin(30)`, Enter; the live region reads "0.5" | RTL |
| A11Y-SCI-02 | Scientific | `sqrt(-1)` sets `aria-invalid` and describes the error | RTL |
| A11Y-SCI-03 | Scientific | The DEG/RAD toggle exposes its pressed or checked state | RTL |
| A11Y-SCI-04 | Scientific | Memory buttons are operable and their names are spoken | RTL |
| A11Y-TIME-01 | Timer | Start, pause and reset with the keyboard only; fake timers; state is announced | RTL |
| A11Y-TIME-02 | Timer | Running 10 min with fake timers: announcements only at the S5 points, and "Time's up" exactly once | RTL |
| A11Y-TIME-03 | Timer | Typed duration `1m30s` sets 1:30; invalid input is described | RTL |
| A11Y-TIME-04 | Timer | Sound is off by default and enabled only after a click | RTL |
| A11Y-STOP-01 | Stopwatch | Lap is announced with the split time | RTL |
| A11Y-FOCUS-01 | All | Open from the toolbar puts focus on the primary control; close returns it to the toolbar button | RTL |
| A11Y-RTL-01 | All | With `dir="rtl"` on the root: panel mirrored, maths runs are LTR and isolated (snapshot of computed `direction`) | RTL |
| A11Y-RTL-02 | Calc | Arabic-Indic digit keys enter digits | RTL (engine already covered) |
| A11Y-AXE-01 | All widgets | No axe violations in default, error and running states, in each theme | axe |
| A11Y-CONTRAST-01 | All widgets | Text and keypad contrast meet AA in all three `@cat/ui` themes | axe / Playwright |
| A11Y-INST-01 | Instruments (A4-T2) | Arrow and bracket keys move and rotate; the reading is announced (debounced) | Plugin harness + Playwright |
| A11Y-INST-02 | Instruments | Every multi-touch gesture has a single-pointer and keyboard alternative | Playwright |

Engine-level behaviour these cases depend on is already covered by unit tests: key mappings, `describeDuration`, `justFinished`, `normalizeKey` and `nudgePose`.
