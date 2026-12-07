# Simulations (A4-T8, ADR-022 Type 3)

Status: **Components built and tested; not mounted by the shell yet** (same host as the widgets, CR-A4-5). Owner: Agent 4.

There are two simulations, a pendulum and a projectile. Each is a widget for an A1-T6 tool window. Neither is persisted in the document. The physics is in `src/simulations/physics.ts`: pure functions in SI units, with no DOM. The pictures are React SVG (numbers only, no HTML sinks).

## Pendulum

**Model:** a simple pendulum released from rest at angle θ₀:

  θ'' = −(g / L) sin θ

There is no small-angle approximation in the motion.

**Numerical method:** classical fourth-order Runge–Kutta (RK4) in fixed steps of 1 ms (`PENDULUM_STEP`). `pendulumAdvance(state, params, dt)` takes as many fixed steps as `dt` needs. So the motion is the same whatever the frame rate, and whether time arrives in one call or many (tested). Each call is limited to 10,000 steps, so a tab that wakes from sleep does not freeze.

**Periods shown:**
- **Formula:** T₀ = 2π√(L/g), the small-angle period taught in school.
- **Exact:** T = 4√(L/g) · K(sin(θ₀/2)). K is the complete elliptic integral of the first kind, computed with the arithmetic–geometric mean: K(k) = π / (2·AGM(1, √(1−k²))).
- **Measured:** the time between the first and third passes through the lowest point, located by linear interpolation between steps. This is what a class would time with a stopwatch.

**Acceptance (tested):**

| Requirement | Result |
|---|---|
| Measured period within 1% of T₀ for θ₀ ≤ 5° (four lengths, four gravities) | within 0.05% |
| Measured period within 0.5% of the reference up to 60° | within 0.01% |
| Energy drift over 30 s at 40° | below 10⁻⁶ |

**Inputs:**
- Length: 0.1–20 m.
- Release angle: 1–80°.
- Gravity: Earth 9.81, Moon 1.62, Mars 3.71 or Jupiter 24.79 m/s².

## Projectile

**Model:** constant gravity, no air resistance. Launched at speed v, angle α above horizontal, from height h.

- x(t) = v cos α · t
- y(t) = h + v sin α · t − g t² / 2
- Flight time T: the positive root of y(T) = 0. It is computed as (v sin α + √((v sin α)² + 2gh)) / g. When v sin α < 0 the equivalent form 2h / (√(…) − v sin α) is used, which avoids cancellation.
- Range R = v cos α · T.
- Maximum height H = h + (v sin α)² / 2g, reached at t = v sin α / g.

**Acceptance (tested):** results match the textbook formulas (T = 2v sin α / g, R = v² sin 2α / g, H = v² sin² α / 2g on level ground) to within 10⁻¹². For five cases, including a launch from a height, a horizontal launch, a vertical launch and other planets:
- y(T) = 0 to within 10⁻⁶;
- x(T) = R to within 10⁻⁶;
- the sampled path peaks at H.

**Inputs:**
- Speed: 0.1–200 m/s.
- Angle: 0–90°.
- Height: 0–500 m.
- Gravity: the same presets as the pendulum.

## Controls and accessibility

- **Buttons:** Release or Launch, Pause, Resume, Step (0.1 s) and Reset. Inputs are labelled number fields with units. A value outside the range is described on the field and is not applied (WCAG 3.3.1). Changing a value resets the run.
- **Gravity:** toggle buttons with `aria-pressed`.
- **Picture:** `role="img"`, with a name that gives the current state in words, such as "Pendulum at 12 degrees, 0.4 seconds after release".
- **Announcements:** a polite live region speaks on start, pause, reset and landing, not every frame.
- **Low-power mode** (switch): the picture refreshes 4 times a second instead of 30. The physics is unchanged.
- **Reduced motion** (`prefers-reduced-motion`): the picture moves once a second, a note says so, and Step goes frame by frame.

## Not done yet

- **Mounting** in A1-T6 tool windows (CR-A4-5, with the other widgets).
- **Placing results on the board as ordinary elements.** This should use the A4-T10 builders (PR #39) once they are on `main`, rather than a second element builder. The planned output is a text summary and, for the projectile, the path as a `line` or `stroke` element.
- Air resistance, damping, and a measured-period readout from the live run (the measured value comes from a separate simulation with the same parameters).
