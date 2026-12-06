# @cat/web

**Owner:** Agent 1 (Shell and design system)

The shell application (React, TypeScript strict, Vite, Tailwind via `@cat/ui/tailwind.css`). In A1-T1 it renders a single landing page; routing, providers and layout arrive in A1-T5.

## Backend proxy

The dev (`pnpm dev`, port 5173) and preview (port 4173) servers forward `/api` and `/actuator` to `API_PROXY_TARGET` (default `http://localhost:8080`). Set it in `frontend/.env` (see `frontend/.env.example`) or the shell environment. It is read only by `vite.config.ts` and never reaches browser code.

## Boundary lint (whole workspace)

`pnpm lint` runs `frontend/eslint.config.js`, which applies these rules to every app and package. Their proof is `tooling/eslint/boundaries.test.ts`, run by `pnpm test`.

- `cat-boundaries/imports`: no deep imports, only the dependencies allowed by module-boundaries §2, and no relative imports that leave a package.
- `cat-boundaries/no-prototype` (A1-T12): nothing imports `docs/**`, including the design prototype at `docs/modules/design-system/prototype`. Path aliases with a `docs` or `prototype` segment, and pasted copies in a `prototype/` directory, are rejected too. The prototype is a design reference only (CLAUDE.md §4).
- `no-restricted-imports`: Radix is imported only inside `@cat/ui` (ADR-011).
- `no-restricted-imports` (CR-A2-4): the canvas-engine core (`packages/canvas-engine/src/**` outside `src/view/**`) imports no `react`, `react-dom`, `pixi.js` or `konva` (including subpaths), and no relative path into `view/`. The Radix restriction applies there too. Dynamic `import()` is not covered by this rule; canvas-engine's `src/core-boundary.test.ts` still checks those.
- `packages/*/spike/**` is not linted or formatted (A2-T1 renderer spike, CR-A2-3).
