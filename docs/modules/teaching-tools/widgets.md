# Teaching-tools widgets (A4-T6, A4-T1)

Status: **Components built and tested; not mounted by the shell yet.** Owner: Agent 4.

The calculator, scientific calculator, timer and stopwatch are React components in `src/widgets/`, built only from `@cat/ui` (`Panel`, `Button`, `Field`, `Input`, `Switch`). They are not persisted in the document and draw no canvas content. The logic is in the existing engines (`src/calculator`, `src/timer`); the widgets are thin views over them.

`TOOL_CATALOGUE` marks them `availability: 'component'`: built and tested, but not offered as working, because no shell host mounts them yet (CLAUDE.md §4). A guard test keeps `'component'` limited to tools that have a widget in `TEACHING_TOOL_WIDGETS`.

## Public API

| Export | What it is |
|---|---|
| `CalculatorWidget`, `ScientificCalculatorWidget`, `TimerWidget`, `StopwatchWidget` | The widgets. Props: `onClose?` (Escape and the Close control call it), `framed?` (default `true`: a titled `Panel`; `false`: content only). The clock widgets also take `now?` (time source, for tests) and the timer takes `initialDurationMs?`. |
| `TEACHING_TOOL_WIDGETS` | One descriptor per widget: catalogue `id`, `title`, preferred `width`, `Content` (zero props, unframed, for a host with its own title bar such as an A1-T6 tool window) and `Panel` (zero props, framed). |
| `TEACHING_TOOLS_WIDGET_SLOTS` | The same widgets as `board.panel.bottom` slot contributions behind the `teachingTools` flag (module-boundaries §3.2). |
| `crossedCheckpoint` | Pure timer helper: which accessibility.md S5 announcement point a tick crossed. |

## Behaviour

- **Time** comes from timestamps (`performance.now()` by default), never from counting ticks. The display refreshes every 100 ms while running; a late or skipped tick does not drift the clock.
- **Announcements** (accessibility.md §2):
  - Calculators speak results and errors only, through a `role="status"` region, not every digit.
  - The timer speaks on start, pause and reset, at each whole minute left, and at 30 s and 10 s. "Time's up" is a `role="alert"`, given once.
  - The stopwatch speaks on pause and on each lap, with the split.
- **Keyboard:** the basic calculator takes `basicKeyToAction` keys anywhere in the widget. Enter and Space on a focused key press that key. Ctrl, Meta and Alt chords are never intercepted. The scientific calculator evaluates on Enter in the expression field. Escape calls `onClose` and never clears (ADR-014).
- **Sound:** the timer chime is off by default. The Web Audio context is created only when the teacher turns the sound switch on (a user gesture). Where Web Audio is missing, the switch is disabled with a visible explanation.
- **Right-to-left pages:** displays, the expression field, timer digits and the keypad stay left to right in an isolated run (accessibility.md R2, R3).
- **No HTML sinks:** the widgets render React elements and text only (`no-html-sinks.test.ts` scans `.tsx` too). The scientific calculator uses the package's own parser, not `eval`.

## Tests

`src/widgets/widgets.test.tsx` (React Testing Library, fake timers and a fake clock, `axeViolations` from `@cat/ui/testing`) covers these accessibility.md §6 cases: A11Y-CALC-01 to 07, A11Y-SCI-01 to 04, A11Y-TIME-01 to 04, A11Y-STOP-01, A11Y-RTL-01 and A11Y-AXE-01 (default, error and running states). `src/timer/checkpoint.test.ts` covers `crossedCheckpoint`.

## Not done yet (needs the shell)

These are listed as **CR-A4-5** for Agent 1 (A1-T6 tool windows):

1. **Mount the widgets.** Add a `WindowKind` per widget and use `TEACHING_TOOL_WIDGETS[].Content` in `WindowHost`. Open them from the Tools tray catalogue entries behind the `teachingTools` flag. Then change their `availability` and catalogue `status` together, and add the E2E spec under `frontend/e2e/specs/teaching-tools/`. This includes the pendulum and projectile simulations (A4-T8, `simulations.md`): the shell's `tools/science` entries `pendulum` and `projectile` (owner A4-T8) should link to `teaching-tools/pendulum` and `teaching-tools/projectile`. Likewise the `classroom` entries `dice`, `picker` and `points` (owner A4-T9) should link to `teaching-tools/dice`, `teaching-tools/name-picker` and `teaching-tools/team-points` (`classroom.md`), and the `live-lesson` entries `record` and `doccam` to `teaching-tools/screen-recording` and `teaching-tools/document-camera` (`media.md`).
2. **Escape in a tool window** (ADR-014): `ToolWindow` does not close on Escape today. The widgets' own Escape handling needs `onClose`, which a zero-prop `Content` cannot receive.
3. **Focus on open** (A11Y-FOCUS-01): `ToolWindow` focuses its own frame after mount. Focus should go to the widget's primary control.
4. **State on reopen** (A11Y-CALC-07, ADR-014): closing a window unmounts the widget, so its calculation is lost. Either keep closed calculator windows mounted and hidden, or keep the state in a session store.

Also outstanding:

- **A11Y-CONTRAST-01** and axe in each theme. jsdom cannot compute colour contrast, so this needs Playwright once the widgets are mounted.
- **A11Y-CALC-08** does not apply yet: no widget has a menu or modal inside it.
