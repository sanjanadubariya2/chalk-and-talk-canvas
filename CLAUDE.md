# CLAUDE.md — Chalk-and-Talk Canvas

These rules apply to every agent (human or AI) working in this repository. If a rule here conflicts with an instruction in a task file, this file wins unless the Lead Architect has recorded an explicit exception in `docs/architecture/system-architecture.md` § Decision Log.

## 1. What we are building

Chalk-and-Talk Canvas is a teaching whiteboard. Teachers draw, write and present on an infinite, multi-page canvas. They use teaching tools such as rulers, protractors, timers and 3D models, organise boards into curriculum (courses, units and lessons), import documents such as PDFs and images, and get help from an AI teaching assistant.

Read before starting any work:

| Document | Purpose |
|---|---|
| `docs/architecture/system-architecture.md` | System overview, technology stack, decision log (ADRs) |
| `docs/architecture/module-boundaries.md` | Module ownership, allowed dependencies, extension points |
| `docs/architecture/canvas-document-schema.md` | The persisted canvas document format (shared contract) |
| `docs/api-contracts/initial-api-contracts.md` | REST API contract (shared contract) |
| `docs/database/database-design.md` | PostgreSQL schema and conventions |
| `docs/agent-tasks/implementation-backlog.md` | Ordered backlog with owners and dependencies |
| `docs/agent-tasks/agent-N-*.md` | Your current assignment |
| `docs/project-execution/*.md` | Current status, task tracker, agent handoff and next-session notes |

## 2. Technology stack (fixed; changes need an ADR)

- **Frontend:** React, TypeScript (strict), Vite, Tailwind CSS, Zustand (UI state only), TanStack Query (server state only), PixiJS v8 for the canvas renderer (provisional; see ADR-004), Three.js for 3D, pnpm workspaces.
- **Backend:** Java 21, Spring Boot, Spring Modulith (modular monolith), Spring Security, Flyway, Gradle (Kotlin DSL) with wrapper.
- **Database:** PostgreSQL 17.
- **Testing:** Vitest + React Testing Library, Playwright (E2E), JUnit 5 + Testcontainers (backend), Spring Modulith `ApplicationModules.verify()`.

## 3. Ownership

| Owner | Owns (write access) |
|---|---|
| **Lead Architect** | `CLAUDE.md`, `docs/architecture/**`, `docs/api-contracts/**`, `docs/database/**`, `docs/agent-tasks/**`, `docs/project-execution/**`, `contracts/**`, `frontend/packages/contracts/**`, `.github/**` |
| **Agent 1: Shell and design system** | `frontend/` root config (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, ESLint/Prettier/Tailwind presets), `frontend/apps/web/**`, `frontend/packages/ui/**`, `frontend/packages/api-client/**`, `frontend/e2e/**` |
| **Agent 2: Canvas engine** | `frontend/packages/canvas-engine/**` |
| **Agent 3: Backend and database** | `backend/**`, `infrastructure/**`, `contracts/openapi/openapi.json` (generated output only; content changes need an approved contract) |
| **Agent 4: Teaching tools** | `frontend/packages/teaching-tools/**` |
| **Agent 5: Curriculum and documents** | `frontend/packages/curriculum/**` |
| **Agent 6: AI frontend and AI contracts** | `frontend/packages/ai-assistant/**`, `docs/api-contracts/ai/**` (proposals only; they become binding after architect approval) |

Each agent may also write `docs/modules/<own-area>/**` for its own module notes, and its own E2E specs in `frontend/e2e/specs/<own-area>/**` (CR-A5-5). Agent 1 keeps the E2E harness, config, fixtures and `@cat/e2e` dependencies.

**Rules:**
1. Do not modify files outside your ownership. If you need a change elsewhere, write a change request in your PR description or in `docs/agent-tasks/change-requests.md` and name the owner. The Lead Architect approves cross-boundary edits.
2. Adding a dependency to your own package's `package.json` is allowed. The resulting `pnpm-lock.yaml` change is allowed. Changes to root tooling are not.
3. **Shared contracts** cover the canvas document schema, REST API, JSON Schemas under `contracts/`, `@cat/contracts` types and the canvas plugin API. They change only through a PR labelled `contract-change` that the Lead Architect has approved. Update the contract document first, then the code.
4. **No duplicate implementations.** Before writing a utility, component, hook, store or endpoint, search the repository. Shared UI belongs in `@cat/ui`. HTTP and query plumbing belongs in `@cat/api-client`. Geometry and hit-testing belong in `@cat/canvas-engine`. If you need something another module owns, ask for it to be exported.

## 4. Non-negotiable engineering rules

- **No hardcoded credentials.** Never commit secrets, API keys, passwords or tokens, including in tests, docs or sample config. Use environment variables and document them in `.env.example`, which holds placeholder values only. Local development credentials for Docker Compose services also come from `.env`, which is gitignored.
- **No fake functionality.** Do not present stubbed, mocked or hardcoded behaviour as working. Unfinished features must be hidden behind a feature flag or shown with an explicit "Not available yet" state. Mock data is allowed only in tests and in Storybook-style fixtures that are clearly labelled. Never mark a task done with stubbed integration points.
- **The approved prototype is a design reference only.** `docs/modules/design-system/prototype/**` defines the layout and experience to reproduce. Production code must not import it, copy its stand-in renderer, or ship its fixture data or scripted responses (module-boundaries §1.2). A feature that exists only in the prototype, or only as UI, is not implemented.
- **Keep `main` runnable.** Every merge to `main` must build, pass lint, type-check and tests, and start locally (`docker compose up` plus the backend plus `pnpm dev`). Incomplete work ships dark behind feature flags.
- **Contracts before code.** Frontend and backend integrate only through the documented API and canvas contracts.
- **Respect module boundaries.** Packages import other packages only through their public `index.ts` entry point. Deep imports are forbidden and enforced by lint. Backend modules interact only through their public API packages, enforced by Spring Modulith verification.
- **State placement.** Server data lives in TanStack Query. Ephemeral UI state lives in Zustand. Canvas document state lives in the canvas engine's own store. Never copy server data into Zustand.
- **Security.** Validate all input on the server. Enforce authorisation on every resource by checking ownership. Sanitise any user-provided HTML or Markdown before rendering. AI output is untrusted input.
- **Accessibility.** Interactive UI must be keyboard-operable and have accessible names. Meet WCAG 2.2 AA colour contrast in the shell and design system.

## 5. Workflow

- Each agent works on its own branch (`agent-1/frontend`, `agent-2/canvas`, `agent-3/backend`, `agent-4/teaching-tools`, `agent-5/curriculum`, `agent-6/ai-copilot`) in its own git worktree. Rebase on `main` frequently.
- Integrate through PRs into `main`. Keep PRs small, with one backlog item (for example `A2-T3`) per PR where practical. Put the backlog ID in the PR title.
- Use Conventional Commits: `feat(canvas): …`, `fix(backend): …`, `docs(architecture): …`, `test(ui): …`, `chore: …`.
- Never force-push `main`. Never skip hooks.
- Record architectural decisions as ADRs in the Decision Log before acting on them.

## 6. Definition of Done (applies to every task)

1. The acceptance criteria in the task file are met and demonstrated.
2. The required tests are written and passing in CI. New logic has unit tests. Integration points have integration tests.
3. Lint, format and type-check pass with no new warnings or suppressions without justification.
4. No files outside ownership were changed without recorded approval.
5. Docs are updated: module README, contract docs if affected (approved), and `.env.example` if new configuration was added.
6. The application still starts and the existing E2E smoke test passes.
7. Nothing is stubbed while being presented as complete. Known gaps are listed in the PR.

## 7. Commands

CI (`.github/workflows/ci.yml`) runs every check below on each pull request and on `main`. A merge needs all of them green.

**Frontend** (run from `frontend/`; Node 24, pnpm 11.28.10 from `packageManager`):

| Command | What it does |
|---|---|
| `pnpm install` | Installs the workspace (CI uses `--frozen-lockfile`) |
| `pnpm dev` | Dev server on `http://localhost:5173`; proxies `/api` and `/actuator` to `API_PROXY_TARGET` (default `http://localhost:8080`) |
| `pnpm build` | Production build of `@cat/web` |
| `pnpm lint` | ESLint (module boundaries, `--max-warnings=0`) and `prettier --check` |
| `pnpm typecheck` | `tsc` for every package and the tooling |
| `pnpm test` | Vitest, workspace-wide |
| `pnpm e2e:install` | First run only: Playwright Chromium |
| `pnpm e2e` | Playwright; starts the dev server itself |

**Backend** (run from `backend/`; JDK 21 and Docker):

| Command | What it does |
|---|---|
| `docker compose -f infrastructure/docker-compose.yml up -d` | From the repository root, after copying `infrastructure/.env.example` to `infrastructure/.env`: PostgreSQL 17 and object storage |
| `./gradlew bootRun` | API on `http://localhost:8080` (reads `../infrastructure/.env`) |
| `./gradlew test` | Unit and Testcontainers integration tests plus `ApplicationModules.verify()` |
| `./gradlew build` | Spotless check, compile with `-Werror`, tests (what CI runs) |
| `./gradlew exportOpenApi` | Regenerates `contracts/openapi/openapi.json`; CI fails if the committed file is stale |

**Secret scan:** CI runs gitleaks over the full history.
