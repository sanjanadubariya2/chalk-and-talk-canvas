# Classroom widgets (A4-T9, part 1)

Status: **Components built and tested; not mounted by the shell yet** (same host as the other widgets, CR-A4-5). Owner: Agent 4.

There are three widgets in `src/classroom/`, built from `@cat/ui`. None is persisted in the document. The logic is pure (`random.ts`, `points.ts`), and every helper takes its random source as a parameter, so tests are deterministic.

## Dice and random numbers (`DiceWidget`)

- **Dice:** one to four dice with 4, 6, 8, 10, 12 or 20 sides. Each choice is a button with `aria-pressed`. Roll shows the values and the total. The live region says, for example, "Rolled 3, 5 and 6, total 14".
- **Random number:** a whole number from From to To, both included, from −1,000,000 to 1,000,000. A reversed range is reported and the button is disabled. A value that is not a whole number is described on its field.
- **Randomness:** `cryptoRandomInt` uses `crypto.getRandomValues` with rejection sampling, so there is no modulo bias (tested). It does not use `Math.random`.

## Name picker and teams (`NamePickerWidget`)

- Names are typed one per line or separated by commas.
  - Spaces are trimmed and blank entries dropped.
  - Duplicates are kept, because two students can share a first name.
  - At most 200 names, each up to 60 characters, cut by character. The field says when a limit applies.
- **Privacy:** the names exist only in the widget's memory. They are not saved, not put in the document, not sent to the server and not logged. They are gone when the widget closes, and the field's hint says so.
- **Pick a name:** chooses at random. "Leave out names already picked" is on by default; "Put all names back" restores the list. Editing the names clears the picks and the teams.
- **Make teams:** a shuffle (Fisher–Yates), then round-robin, so team sizes differ by at most one. There are 2 to 8 teams, never more teams than names. Each team is a list under a "Team N" heading.
- **Untrusted text:** names are shown as React text only. A test checks that markup in a name stays text.

## Team points (`TeamPointsWidget`)

- **Teams:** 2 to 8, each with an editable name (up to 30 characters).
- **Scoring:** `+1` and `−1` buttons whose accessible names include the visible text and the team, for example "+1, give a point to Owls". Scores are bounded from −999 to 9999.
- **Announcements:** each score has a text name, such as "Owls: 2 points". The live region speaks the new score after each change.
- "Reset scores" keeps the names.

## Not in this PR

- **Screen recording and document camera:** the next A4-T9 PR.
- **Spotlight and screen shade (CR-A4-7, approved 2026-12-07):** these are board overlays (module-boundaries §3.2) exported as `TEACHING_TOOLS_BOARD_OVERLAYS`. Each is a `BoardOverlayContribution` whose `Component` takes `BoardOverlayProps` (`width`, `height`, `onClose`, `focusBoard`, `reducedMotion`). The catalogue lists them as `component`, kind `board-overlay`. The shell's host is Agent 1's part of CR-A4-7.
  - **Spotlight:** darkens the board except a circle.
    - Only the ring and the toolbar take the pointer; the dark area and the hole pass input through.
    - Drag the ring to move it. Arrow keys move it (Shift for bigger steps), `+` and `−` resize it, and Home centres it. Esc or Close spotlight closes it.
    - Smaller and Larger buttons resize it too.
    - A polite live region says where it is ("Spotlight 60% across, 50% down, medium").
  - **Screen shade:** covers the board and reveals it from the top or from the left ("Reveal from the left" / "Reveal from the top").
    - It blocks input only where it covers the board.
    - Drag it to move the edge. Arrow keys along its axis reveal and cover (Shift for bigger steps), Home covers everything, End reveals everything, and Esc or Close shade closes it.
    - The edge animates for 150 ms, except with reduced motion or while dragging.
    - It announces "Screen shade: 30% revealed from the top".
  - **Both:**
    - They take focus as a named `role="group"`, and closing calls `onClose` and then `focusBoard`.
    - Positions are fractions of the viewport, so a resize keeps them, and nothing is persisted.
    - Tests: `src/board-overlays/board-overlays.test.tsx` (RTL and axe).
- The shell's `classroom` catalogue also lists quiz cards, the show-of-hands poll, spin the wheel and word guess with owner A4-T9. They are not in the A4-T9 backlog scope. The Architect needs to assign them, or confirm they belong to a later task.
