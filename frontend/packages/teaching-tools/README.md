# @cat/teaching-tools

Owner: **Agent 4 (Teaching tools)**. Import only from the package entry point (`@cat/teaching-tools`).

## Status

| Area                                                                                 | Logic                                                                                          | UI                                      | Canvas                                                                   |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------ |
| Basic calculator                                                                     | ✅ `basicReducer`                                                                              | ✅ widget; ⏳ shell mounting (CR-A4-5)  | not persisted                                                            |
| Scientific calculator                                                                | ✅ `evaluateExpression`, `scientificReducer`                                                   | ✅ widget; ⏳ shell mounting (CR-A4-5)  | not persisted                                                            |
| Ruler and scale                                                                      | ✅ `src/geometry/ruler.ts`                                                                     | ⏳ A4-T2                                | ⏳ needs A2-T3 plugin API                                                |
| Protractor 180° / 360°                                                               | ✅ `src/geometry/protractor.ts`                                                                | ⏳ A4-T2                                | ⏳ A2-T3                                                                 |
| Compass                                                                              | ✅ `src/geometry/compass.ts`                                                                   | ⏳ A4-T2                                | ⏳ A2-T3                                                                 |
| Divider                                                                              | ✅ `src/geometry/divider.ts`                                                                   | ⏳ needs backlog task (CR-003 d)        | ⏳ A2-T3                                                                 |
| Teaching constructions                                                               | ✅ `src/geometry/constructions.ts` (Agent 4, ADR-012)                                          | n/a                                     | n/a                                                                      |
| Generic geometry (transitional)                                                      | `src/transitional/`: package-private, not exported; replaced by `@cat/canvas-engine` (ADR-012) | n/a                                     | n/a                                                                      |
| Number line                                                                          | ✅ `src/number-line/`                                                                          | ⏳ needs backlog task (CR-003 d)        | ⏳ needs approved `customType` (CR-004)                                  |
| Stopwatch and timer                                                                  | ✅ `src/timer/`                                                                                | ✅ widgets; ⏳ shell mounting (CR-A4-5) | not persisted                                                            |
| Pointer and keyboard control of instruments                                          | ✅ `src/interaction/`                                                                          | —                                       | ⏳ A2-T3                                                                 |
| Dice, name picker and teams, team points                                             | ✅ `src/classroom/`                                                                            | ✅ widgets; ⏳ shell mounting (CR-A4-5) | not persisted                                                            |
| Screen recording and document camera                                                 | ✅ `src/media/`                                                                                | ✅ widgets; ⏳ shell mounting (CR-A4-5) | not persisted; nothing uploaded                                          |
| Pendulum and projectile (ADR-022 Type 3)                                             | ✅ `src/simulations/physics.ts`                                                                | ✅ widgets; ⏳ shell mounting (CR-A4-5) | not persisted                                                            |
| 3D solid drawings and nets (ADR-022 Type 1)                                          | ✅ `src/solids/`                                                                               | ⏳ insert UI needs A1-T6                | ✅ `solidsPlugin` (`teaching-tools/solid`; customType awaiting approval) |
| Insert formats (table, mind map, tree, timeline, T-chart, Venn, process flow, cycle) | ✅ `src/insert-formats/` (A4-T10)                                                              | ⏳ insert menu (Agent 1)                | ✅ ordinary elements as `insert` operations                              |

The calculator, scientific calculator, timer and stopwatch widgets (`src/widgets/`, A4-T6 and A4-T1) the pendulum and projectile simulations (`src/simulations/`, A4-T8), the dice, name picker and team points (`src/classroom/`, A4-T9), and the screen recorder and document camera (`src/media/`, A4-T9) are built from `@cat/ui` and tested, and `TOOL_CATALOGUE` marks them `availability: 'component'`. The shell does not mount them yet (CR-A4-5), so they are still not offered as working. Every other tool is `'engine-only'` or `'planned'`. See `docs/modules/teaching-tools/widgets.md`.

## Related docs

- `docs/modules/teaching-tools/numerical-precision.md`: precision assumptions and every tolerance
- `docs/modules/teaching-tools/accessibility.md`: keyboard, screen reader, focus and RTL requirements, and test cases
- `docs/modules/teaching-tools/workspace-integration.md`: steps after A1-T1 merges
- `docs/modules/teaching-tools/catalogue.md`: tool catalogue (draft, awaiting Architect review)
- `docs/modules/teaching-tools/widgets.md`: calculator, timer and stopwatch widgets, and what the shell still needs
- `docs/modules/teaching-tools/classroom.md`: dice, name picker and teams, team points; privacy of names
- `docs/modules/teaching-tools/media.md`: screen recording (with Capture still) and document camera; permissions, no upload
- `docs/modules/teaching-tools/simulations.md`: pendulum and projectile simulations: physics, accuracy and controls

## Commands

The package uses the canonical workspace toolchain (CR-A4-1); there is no package-local config or lockfile. Run the commands in CLAUDE.md §7 from `frontend/`:

```sh
corepack pnpm install
corepack pnpm lint
corepack pnpm typecheck                              # or: corepack pnpm --filter @cat/teaching-tools typecheck
corepack pnpm test                                   # or: corepack pnpm exec vitest run packages/teaching-tools
```

`tsconfig.json` adds only `types: ["node"]` to the base, for the no-`eval` source scan in `evaluator.test.ts`. `src/test-support/` holds test-only helpers and is not exported.

## Conventions

- **Coordinates.** World space is y-down (canvas-document-schema §2). _World angles_ are radians, clockwise on screen, which matches the schema's `rotation`. _Readings_ shown to students (protractor, angle measurements) are degrees, counter-clockwise on screen.
- **Numbers.** Results are displayed to 12 significant digits (`formatNumber`), so `0.1 + 0.2` shows `0.3`. Plain notation is used for 1e-6 ≤ |x| < 1e12 and scientific notation (`1.5e+15`) outside that range. Negative zero is never shown.
- **Errors.** The calculator never throws to callers. It returns `Result<number, CalcError>` with kind `empty | syntax | unknown-identifier | wrong-arity | division-by-zero | domain | overflow`.
- **No dynamic code.** The expression evaluator is a hand-written tokenizer and recursive-descent parser. A unit test fails if the calculator sources contain `eval` or `Function(`.
- **Time.** The timer and stopwatch are computed from `now` timestamps (for example `performance.now()`), never by counting ticks.
- **Gestures.** Instrument gestures are computed from the pose at gesture start plus the pointer positions at start and now, so long drags do not drift.

## Scientific expression syntax

Precedence, from lowest to highest: `+ −`, then `× ÷` and implicit multiplication, then unary minus, then `^` (right-associative), then postfix `!` and `%`. So `-2^2 = -4`, `2^3^2 = 512` and `6/2(1+2) = 9`.

- **Functions:** `sin cos tan asin acos atan` (also `arcsin`, `arccos`, `arctan`), `sinh cosh tanh ln log(x) log(x, base) sqrt √ cbrt root(x, n) abs exp nCr nPr`.
- **Constants and registers:** `pi`/`π`, `e`, `Ans`, `M` (memory).
- **Number format:** scientific notation uses an upper-case `E` (`1.5E3`). A lower-case `e` is always Euler's number.
- **Degree mode:** results are exact at multiples of 30° for sin/cos and of 45° for tan. `tan(90°)` returns a domain error.
- **Keyboard (ADR-014):** no key clears a calculation; AC/C are explicit controls. Escape is reserved for closing the panel (`isPanelDismissKey`).
- **Radian mode:** arguments within 4 ulps of a multiple of π/2 are treated as exact. So `sin(pi)` is 0, `cos(pi/2)` is 0, and `tan(pi/2)` and `tan(3pi/2)` are domain errors. Values deliberately near the asymptote are computed normally. See numerical-precision.md §4.

## Basic calculator semantics

The basic calculator uses immediate execution (`2 + 3 × 4 = 20`). It also supports operator replacement, repeated `=`, and `%` relative to the accumulator after `+` or `−`. See the header comment in `src/calculator/basic.ts` for the full rules.
