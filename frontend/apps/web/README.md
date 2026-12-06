# @cat/web

**Owner:** Agent 1 (Shell and design system)

The shell application (React, TypeScript strict, Vite, Tailwind via `@cat/ui/tailwind.css`).

## Shell (A1-T5)

- **Providers** (`src/AppProviders.tsx`, mounted only here): appearance (`ThemeProvider`), TanStack Query (`createQueryClient` from `@cat/api-client`), `FeaturesProvider`, the shell registry, tooltips and toasts.
- **Router** (React Router 8, library mode, ADR-010; `src/router.tsx`): a root layout, `/` redirects to `/boards`, every registered route renders inside the layout, `*` shows the not-found page, and a root error boundary (`RouteErrorPage`) catches render errors.
- **Registry** (`src/shell/registry.ts`): implements the shell extension points from `@cat/contracts` (module-boundaries §3.2). Contributions are validated on registration: unique ids and paths, known slots and flags, and right-sidebar contributions fill one of the four fixed tabs (`properties`, `toolbox`, `library`, `copilot`, ADR-023) exactly once. `useSlot(slot)` and `<SlotOutlet>` render a slot's enabled contributions by `order`; `useSidebarTabs()` returns the four tabs in prototype order for the board screen (A1-T6). Feature packages' contributions are registered in `src/shell/contributions.ts`.
- **Feature flags** (`src/features`): `ai` and `sharing` come from `GET /api/v1/system/capabilities`; `speech` (off by default, ADR-024) and `teachingTools` come from `VITE_FEATURE_*` build variables. While capabilities load, and if they fail, **every** flag is off. A failure shows a visible notice with a retry. Contributions whose flag is off are hidden from navigation; a flagged route shows an explicit "Not available" state.
- **Layout** (`src/layout/AppLayout.tsx`): skip link, top bar (product link, main navigation, appearance menu), the capabilities notice and the content. Below 768 px the main navigation becomes a bottom bar within thumb reach (ADR-025). Targets follow the density tokens and are at least 44 px on coarse pointers (56 px at interactive-flat-panel density). No hover-only actions.
- **Placeholders**: `/boards` states that boards are not available yet; sign-in and the board list arrive in A1-T3.

Checks: `src/**/*.test.ts(x)` (registry, flags, provider failure path, routing, error boundary, keyboard) and `e2e/specs/shell/layout.spec.ts` (360 px phone, 768 px tablet, 1280 px desktop and 1920 px touch panel: no horizontal scroll, target sizes, keyboard order, axe).

## Backend proxy

The dev (`pnpm dev`, port 5173) and preview (port 4173) servers forward `/api` and `/actuator` to `API_PROXY_TARGET` (default `http://localhost:8080`). Set it in `frontend/.env` (see `frontend/.env.example`) or the shell environment. It is read only by `vite.config.ts` and never reaches browser code.

## Boundary lint (whole workspace)

`pnpm lint` runs `frontend/eslint.config.js`, which applies these rules to every app and package. Their proof is `tooling/eslint/boundaries.test.ts`, run by `pnpm test`.

- `cat-boundaries/imports`: no deep imports, only the dependencies allowed by module-boundaries §2, and no relative imports that leave a package.
- `cat-boundaries/no-prototype` (A1-T12): nothing imports `docs/**`, including the design prototype at `docs/modules/design-system/prototype`. Path aliases with a `docs` or `prototype` segment, and pasted copies in a `prototype/` directory, are rejected too. The prototype is a design reference only (CLAUDE.md §4).
- `no-restricted-imports`: Radix is imported only inside `@cat/ui` (ADR-011).
- `no-restricted-imports` (CR-A2-4): the canvas-engine core (`packages/canvas-engine/src/**` outside `src/view/**`) imports no `react`, `react-dom`, `pixi.js` or `konva` (including subpaths), and no relative path into `view/`. The Radix restriction applies there too. Dynamic `import()` is not covered by this rule; canvas-engine's `src/core-boundary.test.ts` still checks those.
- `no-restricted-properties` and `no-restricted-syntax` (CR-A2-6): `canvas-engine`, `teaching-tools`, `curriculum` and `ai-assistant` never write HTML strings into the DOM: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`/`writeln`, `createContextualFragment`, `srcdoc` (property, attribute or JSX `srcDoc`), `dangerouslySetInnerHTML` or `DOMParser`.
- `packages/*/spike/**` is not linted or formatted (A2-T1 renderer spike, CR-A2-3).
