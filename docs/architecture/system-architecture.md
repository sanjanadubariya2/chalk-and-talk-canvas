# System Architecture

Status: **Approved by the Lead Architect** · Last updated: 2026-11-22 (ADR-015 to ADR-024; v1 sharing scope; product definition in `master-product-definition.md`)

## 1. Context

Chalk-and-Talk Canvas is a browser-based teaching whiteboard. Its primary users are teachers who prepare and deliver lessons on laptops, tablets and classroom interactive flat panels. These panels often have low-power GPUs and touch or pen input.

### Capabilities, in priority order

1. **Foundations:** an application shell, a design system, authentication, a board list and a persistent backend.
2. **Canvas:** an infinite, multi-page canvas with pen, highlighter, eraser, shapes, text, selection, transform, undo/redo, pan/zoom and autosave.
3. **Teaching tools:** ruler, protractor, compass, timer, graph and function plotter, and 3D model viewer.
4. **Curriculum and documents:** courses, units and lessons linked to boards, plus PDF and image import onto the canvas.
5. **AI assistant:** a contextual teaching assistant that proposes content and canvas changes. The user must accept a proposal before anything changes.
6. **Sharing (v1 scope, ADR-019):** revocable read-only view links and a Copy board action.
7. **Quality:** integration tests, E2E tests and performance budgets.

The product scope and the status of every capability are in `master-product-definition.md`. The approved prototype (`docs/modules/design-system/prototype`) is the design reference only. Production code never imports it, and none of its stand-ins count as delivered functionality.

### Out of scope for the initial phases

These are deliberately deferred. The design must not prevent them.

- Real-time multi-user collaboration (see ADR-008).
- Student accounts and classes.
- Sharing beyond v1 view links and Copy board: named viewers, named editors and simultaneous editing (ADR-019).
- Native or mobile apps.
- Offline-first editing. Local unsaved-changes recovery is in scope.

## 2. High-level view

```
┌─────────────────────────────── Browser (SPA) ───────────────────────────────┐
│  apps/web (Shell: routing, layout, auth pages, providers)  ── Agent 1        │
│     │ composes                                                               │
│     ├── @cat/ui            design system (Tailwind + headless primitives)    │
│     ├── @cat/api-client    fetch wrapper, CSRF, errors, QueryClient          │
│     ├── @cat/canvas-engine document store, renderer (PixiJS), tools,         │
│     │                      plugin API, persistence adapter  ── Agent 2       │
│     ├── @cat/teaching-tools  canvas plugins + widgets (Three.js) ── Agent 4  │
│     ├── @cat/curriculum      course/lesson UI, PDF/image import ── Agent 5   │
│     ├── @cat/ai-assistant    assistant panel, proposals UI    ── Agent 6     │
│     └── @cat/contracts       shared TS types + schemas (Architect)           │
└───────────────────────────────────────┬─────────────────────────────────────┘
                                        │ HTTPS, JSON, /api/v1, session cookie + CSRF
                                        │ SSE for AI streaming
┌───────────────────────────────────────▼─────────────────────────────────────┐
│  Spring Boot modular monolith (Spring Modulith)                ── Agent 3    │
│   identity │ board │ asset │ curriculum │ ai │ system │ shared (kernel)      │
└───────┬───────────────────────────┬──────────────────────────────┬──────────┘
        │ JDBC (Flyway-managed)     │ Object storage port           │ AI provider port
   ┌────▼─────┐               ┌─────▼───────────────┐         ┌────▼──────────┐
   │PostgreSQL│               │Local FS (dev) /     │         │LLM provider   │
   │   17     │               │S3-compatible (prod) │         │(ADR-009)      │
   └──────────┘               └─────────────────────┘         └───────────────┘
```

Deployment unit: one backend JAR or container and one static SPA bundle. In production a reverse proxy or the backend serves the bundle from the same origin, so cookies are first-party and no CORS is needed. In development, Vite proxies `/api` to `localhost:8080`.

## 3. Repository layout

```
/
├── CLAUDE.md                       project rules
├── README.md
├── contracts/                      machine-readable shared contracts (Architect)
│   ├── canvas/canvas-document.schema.json
│   └── openapi/openapi.json        exported from backend; CI checks freshness
├── docs/
│   ├── architecture/  api-contracts/  database/  agent-tasks/
│   └── modules/<area>/             per-module notes written by owning agents
├── frontend/                       pnpm workspace (Agent 1 owns root config)
│   ├── apps/web/                   shell application
│   ├── packages/{ui,api-client,contracts,canvas-engine,
│   │             teaching-tools,curriculum,ai-assistant}/
│   └── e2e/                        Playwright tests
├── backend/                        Gradle project, Spring Boot (Agent 3)
├── infrastructure/                 docker-compose (Postgres, MinIO), Dockerfiles (Agent 3)
└── .github/workflows/              CI (Architect)
```

## 4. Frontend architecture

### 4.1 Packages

Each package has a `package.json`, an `src/index.ts` public entry point, its own tests and a README. Packages are TypeScript source packages consumed by Vite directly. They are not pre-built, so there is no separate library build step during development.

| Package | Responsibility |
|---|---|
| `apps/web` | Routing, layout, providers (QueryClient, theme, feature flags), auth pages, board list, board page composition, error boundaries |
| `@cat/ui` | Design tokens (Tailwind preset), primitives (Button, IconButton, Input, Dialog, Popover, Tooltip, Toast, Menu, Tabs, Panel, Toolbar), icons, theming (light, dark, chalkboard) |
| `@cat/api-client` | `apiFetch` (CSRF, problem+json errors, 401 handling), generated API types, QueryClient factory, query key conventions |
| `@cat/contracts` | Canvas document TS types, Zod schemas, migrations, plugin API interfaces, shared enums |
| `@cat/canvas-engine` | Framework-agnostic engine core plus a thin React binding (`<CanvasView>`, `useEngine`) |
| `@cat/teaching-tools` | Engine plugins (tools and custom elements) and non-canvas widgets |
| `@cat/curriculum` | Curriculum routes and components, document import plugins |
| `@cat/ai-assistant` | Assistant panel, conversation UI, proposal preview and apply |

### 4.2 Composition

Feature packages never import each other. The shell composes them in three ways:

- **Routes:** each feature package exports route definitions such as `curriculumRoutes`, which the shell mounts.
- **Slots:** the board page exposes named UI slots (`toolbar.tools`, `sidebar.right`, `panel.bottom`). Features export slot contributions.
- **Canvas plugins:** features register tools and custom element types with the engine through the plugin API defined in `@cat/contracts`.

### 4.3 State

| Kind | Where it lives | Example |
|---|---|---|
| Server state | TanStack Query | board list, board metadata, courses, current user |
| Canvas document | Engine store (outside React; subscribe via selectors) | elements, pages |
| Ephemeral UI | Zustand, one store per package and never shared across packages | active tool, open panels, viewport |
| URL state | Router | board ID, page ID |

Document load and save go through the engine's persistence adapter. The shell injects an adapter built on `@cat/api-client`, so the engine does not depend on HTTP.

## 5. Backend architecture

A Spring Modulith modular monolith in package `com.chalkandtalk`:

| Module | Responsibility |
|---|---|
| `identity` | Users, registration, login and logout, sessions, current user |
| `board` | Board metadata, canvas document persistence, optimistic concurrency, revisions |
| `asset` | Upload, validation, storage port (filesystem or S3), streaming download |
| `curriculum` | Courses, units, lessons, ordering, lesson-to-board links |
| `ai` | Conversations, provider gateway port, streaming, usage accounting, rate limits |
| `system` | Capabilities and feature flags endpoint, build info |
| `shared` | Kernel: IDs, problem-details error handling, clock, pagination types. It contains no business logic. |

Each module uses a `api/` sub-package (its public service interfaces, DTOs and events), `web/` (controllers), and `internal/` (entities, repositories, implementation). Modules call other modules only through `api/` or by publishing and consuming application events. `ApplicationModules.of(...).verify()` runs in CI.

Cross-cutting choices:

- Errors are returned as RFC 9457 `application/problem+json`.
- Validation uses Jakarta Bean Validation on DTOs. Canvas documents are additionally validated against `contracts/canvas/canvas-document.schema.json`.
- Persistence uses Spring Data JPA. Canvas content is stored as `jsonb` and mapped as a string or `JsonNode`, so the backend does not model elements.
- Configuration comes from `application.yml` with environment variable overrides. No secrets live in the repository.
- Observability uses Actuator (only `/actuator/health` is public; everything else is restricted), structured JSON logs and a request ID filter. `/actuator/info` is not exposed on either port (2026-12-07, decided on #140: nothing uses it, and it would disclose build details).
  - **Health (2026-12-07).** `/actuator/health` (which includes the database check) is the container health check and the readiness signal. No separate liveness or readiness endpoints in v1.
  - **Metrics (2026-12-07).** Micrometer Prometheus metrics are available only on a separate management port (`MANAGEMENT_PORT`), which the deployment does not publish; Prometheus scrapes it on the internal network. That port exposes `health` and `prometheus` only, never `env`, `heapdump`, `configprops` or similar. With `MANAGEMENT_PORT` unset there is no metrics endpoint. The public `/actuator/health` stays on the main port.
  - **Single-image deployment (2026-12-07).** The production image may serve the built web app from the backend. Anonymous `GET` is allowed for paths outside `/api/**`, `/actuator/**` and `/v3/**` only when the web-app directory is configured. Unknown `/api/**` paths stay `404` problem+json, and a missing static file stays `404` (only app routes fall back to `index.html`). Responses carry the security headers (CSP, `X-Content-Type-Options`, `Referrer-Policy`, frame protection); `index.html` is not cached and hashed assets are cached long-term.

## 6. Security model

- **Authentication:** email and password, hashed with Argon2id through Spring Security's `DelegatingPasswordEncoder`. Sessions are server-side (Spring Session JDBC) and use an `HttpOnly`, `Secure`, `SameSite=Lax` cookie.
- **CSRF:** Spring's cookie-based CSRF token (`XSRF-TOKEN` cookie, `X-XSRF-TOKEN` header). `@cat/api-client` handles it automatically.
- **Authorisation:** every resource is owner-only, except for the single v1 sharing exception below. Each service method checks `ownerId == currentUser`. Return `404` rather than `403` for resources the user does not own, so their existence is not revealed.
- **Sharing (ADR-019):** a view link gives anonymous, read-only access to exactly **one** board's current saved document and the assets that document references. It gives no access to anything else.
  - **Tokens:** 256-bit random, shown once, stored only as a SHA-256 hash, compared in constant time.
  - **Expiry and revocation:** a revoked, expired or deleted-board link returns `404`, effective immediately.
  - **Privacy:** shared responses never contain owner identity.
  - **Abuse protection:** viewer endpoints are rate-limited per IP; tokens are redacted from logs; responses carry `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`.
  - **Copy board** requires a signed-in teacher and a CSRF token, and creates an independent board owned by that teacher.
  - The contract is in `docs/api-contracts/sharing.md`.
- **Uploads:** an allow-list of MIME types, verified by magic bytes. Size limits apply. Files are served with `Content-Disposition` and `X-Content-Type-Options: nosniff`. SVG is not allowed in phase 1.
- **AI:** provider keys live only on the server, in environment variables. The browser never talks to an AI provider directly. AI output is treated as untrusted. Canvas changes from AI are proposals that the user must accept.

## 7. Quality attributes and budgets

| Attribute | Target |
|---|---|
| Ink latency (pointer to pixel) | ≤ 16 ms per frame on a mid-range laptop. A recorded figure on a low-end panel or Chromebook class device, measured in A2-T1. |
| Pan and zoom | ≥ 55 fps with 5,000 strokes on a page (mid-range laptop) |
| Board open | ≤ 1.5 s for a 2 MB document over a local network |
| Autosave | debounced 2 s after the last change; never loses more than 5 s of work after a crash (local recovery buffer) |
| Initial JS (shell route) | ≤ 250 kB gzip. Canvas and Three.js are lazy-loaded. |
| Backend p95 | ≤ 200 ms for CRUD endpoints, excluding uploads and AI |

## 8. Decision Log (ADRs)

| ID | Decision | Status |
|---|---|---|
| ADR-001 | **Modular monolith backend** with Spring Modulith-enforced module boundaries. A single deployable gives the lowest operational cost, and module boundaries keep future extraction possible. | Accepted |
| ADR-002 | **pnpm workspace with source packages** for frontend modules. Each agent owns a package. Boundaries are enforced through `exports` and ESLint (`eslint-plugin-boundaries` or an equivalent). | Accepted |
| ADR-003 | **Contracts live in `contracts/` and `@cat/contracts`** and are owned by the Architect. The REST API is approved in Markdown. The backend exports `openapi.json` with springdoc. Frontend types are generated with `openapi-typescript`. CI fails if the export is stale. | Accepted |
| ADR-004 | **Canvas renderer: PixiJS v8 (WebGL, with WebGPU optional), behind an engine-owned `Renderer` interface.** The document model, hit-testing, tools and selection are renderer-independent. See §9. **Scoped exception (CR-A2-1, 2026-11-22):** the renderer-independent engine core may merge before this decision. The renderer, the React binding and the plugin `RenderContext` may not. The spike must include a low-end or IFP-class device. **A2-T1 result (2026-12-06):** PixiJS v8 with a render-group camera container is the **recommended candidate** (D1 laptop: 59.6 vs 14.4 fps at 5,000 strokes, 59.4 vs 7.0 fps at 10,000, well above the 1.5× rule). It carries three binding conditions and the hardware evidence is still missing; see §9.4. | **Provisional: PixiJS recommended.** A2-T2 may start (product owner, 2026-12-06). Real-panel validation still gates confirmation (§9.4). |
| ADR-005 | **Canvas document as a versioned JSON document** stored as `jsonb`, one current document per board. Saves are whole-document with optimistic concurrency (revision plus `If-Match`). | Accepted for phases 1–3 |
| ADR-006 | **Server-side sessions with cookies** (Spring Session JDBC) plus CSRF, instead of JWTs in browser storage. | Accepted |
| ADR-007 | **Object storage port:** local filesystem in development, S3-compatible storage in production. **Local parity service (CR-A3-6, product owner 2026-11-22):** PGSTY Silo (`docker.io/pgsty/silo`, pinned). It is an independently maintained AGPL-3.0 fork of MinIO, not MinIO Community Edition, and is used for local development only. It is never bundled or distributed. The backend reaches storage only through the storage port, so the provider can change. | Accepted |
| ADR-008 | **Real-time collaboration deferred.** The schema uses a flat element map, stable IDs and fractional z-indices, so a later CRDT or OT layer (for example Yjs) can be added without a format rewrite. | Deferred |
| ADR-009 | **AI provider behind a backend `AiProvider` port.** The provider, model and limits are configured through environment variables. **Provider-independent (product owner 2026-11-22):** no provider is locked in. No code, contract or default configuration may assume a specific provider. Before any recommendation, A6-T5 delivers a provider comparison covering cost, latency, structured-output reliability, availability and privacy. The provider and model are then recorded here. | Open |
| ADR-010 | **Router: React Router (library mode).** This is a small, well-known API, and feature packages export route objects. | Accepted |
| ADR-011 | **Headless UI primitives: Radix UI, styled with Tailwind** inside `@cat/ui`. Feature packages must not import Radix directly. | Accepted |
| ADR-012 | **Geometry ownership:** Agent 2 (`@cat/canvas-engine`) owns canvas and vector geometry infrastructure, exported through its public API: vector maths and `Vec2` helpers, coordinate transforms, line and segment intersections, distances, projections, polygon area and perimeter, hit-testing and spatial queries. Agent 4 (`@cat/teaching-tools`) owns teaching-specific geometry: instruments (ruler, protractor, set square, compass, divider), the number line and teaching constructions (bisectors, perpendiculars, triangle construction, circumcircle and incircle, regular polygons). The `Vec2` type lives in `@cat/contracts` (CR-A4-2). Until the engine exports exist, Agent 4 may keep a package-private transitional copy, not exported, and deletes it on adoption. | Accepted (product owner, 2026-11-22) |
| ADR-013 | **Number direction is locale-independent:** number lines, rulers, axes and protractor scales always increase from left to right, whatever the interface's text direction. RTL affects layout and text only. | Accepted (product owner, 2026-11-22) |
| ADR-014 | **Escape key:** Escape closes the active calculator or tool panel when no modal dialog or in-progress interaction needs the key. It never discards user work, never clears a calculation, and never bypasses a modal confirmation. Calculators clear only through their explicit clear controls. | Accepted (product owner, 2026-11-22) |
| ADR-015 | **Typography:** Atkinson Hyperlegible Next for UI and body, Bricolage Grotesque for headings. Self-hosted (SIL OFL), only the weights defined in `@cat/ui`, no other UI typefaces. Supersedes Inter and Plus Jakarta Sans. | Accepted (product owner, 2026-11-22) |
| ADR-016 | **Configurable handwriting:** the document stores a text *style* (`handwriting` = print, `cursive` = joined) and an optional `handwritingStyle` id. A font registry in `@cat/ui` maps ids to bundled fonts per locale or institution. Defaults (Playpen Sans, Playwrite GB J) are configuration, not contract. Unknown ids fall back to the default for the style. Schema change through AR-T2 (CR-A1-4, amended). | Accepted (product owner, 2026-11-22) |
| ADR-017 | **Canvas surfaces and theme-aware ink:** Paper, Graphite and Chalkboard are page content, independent of the app appearance (Light, Dark, Auto). Ink is chosen as a slot, resolved to the surface shade, and stored as a fixed hex colour. The mapping and contrast figures are in `master-product-definition.md` §3.3. The data lives in `@cat/ui`; the engine receives only hex. | Accepted (product owner, 2026-11-22) |
| ADR-018 | **Background change never recolours content.** The optional Improve visibility action computes a colour plan for content below 3:1 on the new surface. It shows a preview, needs confirmation, and applies as one engine transaction (one undo step). Cancelling changes nothing. The plan is computed by the engine (A2-T5) from mapping data supplied by `@cat/ui` (A1-T2). The UI is A1-T11. | Accepted (product owner, 2026-11-22) |
| ADR-019 | **v1 sharing:** Owner, plus revocable, optionally expiring, anonymous read-only **view links** scoped to one board and its referenced assets. **Copy board** is an action available to signed-in teachers from a view link, not an access level. A link shows the current saved revision. Named viewers, named editors and simultaneous editing are deferred (ADR-008 still applies). Implemented in the backend `board` module. See §6 and `docs/api-contracts/sharing.md`. | Accepted (product owner, 2026-11-22) |
| ADR-020 | **Saving and recovery:** reaffirms ADR-005. Engine-side autosave, debounced 2 s. Save-status model: `saved`, `saving`, `unsaved`, `offline`, `error`, `conflict`. A `412` never overwrites the server copy. An IndexedDB recovery buffer is offered on reopen when it is newer than the server revision. The app warns before unloading with unsaved changes. Local recovery is client-side (Agent 2). The backend guarantees only revision semantics. | Accepted (product owner, 2026-11-22) |
| ADR-021 | **External services are classified truthfully:** (1) in-app, (2) external service in a new tab, (3) needs backend or API integration, (4) deferred. The feature catalogue carries the category, and the UI labels category 2 as "opens in a new tab". No launcher is described as an in-app integration. The table is in `master-product-definition.md` §4.6. | Accepted (product owner, 2026-11-22) |
| ADR-022 | **Three distinct kinds of 3D**, each with its own task and element type: Type 1 `teaching-tools/solid` (2D vector drawing of a solid, hidden edges dashed); Type 2 `teaching-tools/model-3d` (interactive Three.js, lazy-loaded, hosted in an engine overlay); Type 3 simulations (tool-window widgets with documented models; results placed as ordinary elements). Agent 4 implements all three. Agent 2 provides only the plugin drawing and overlay hosts. | Accepted (product owner, 2026-11-22) |
| ADR-023 | **Copilot placement and workflow:** the Copilot stays in the prototype's right-sidebar Copilot tab. The sidebar slot supports tab contributions (module-boundaries §3.2). Agent 6's panel fills that tab. Proposals always preview first, need explicit accept or reject, and apply as one undo step through the plugin API. When unavailable, the panel shows an honest unavailable state. | Accepted (product owner, 2026-11-22) |
| ADR-024 | **Speech features** (dictation, live captions, voice commands) use the browser vendor's speech service. They ship behind the `speech` feature flag, **off by default**, until an audio-processing, retention and privacy assessment (AR-T11) is approved. | **Flag-gated: assessment pending** |
| ADR-025 | **Every device size and input type (product owner, 2026-12-06).** The interface must work on laptops and desktops, tablets in both orientations, and interactive flat panels of any size (55" to 98", 1080p or 4K, OS scaling 100 to 200 %). Layout adapts to the CSS viewport, `pointer: coarse` and a user **UI size** setting. Physical panel size cannot be detected from the browser, so it is never guessed. Mouse, touch and pen go through Pointer Events: pen pressure, two-finger pan and pinch zoom, palm rejection while a pen is active, and no hover-only actions. Touch targets are at least 44 × 44 CSS px. On panels and touch layouts, primary actions stay within reach at the bottom (MPD §3.5). The canvas is resolution-independent: it resizes on `ResizeObserver`, follows DPR changes and caps its backing resolution on 4K panels to protect weak GPUs. Below 768 CSS px (phones), boards can be viewed, panned, zoomed and drawn on with the pen, while full editing panels collapse into sheets. Viewport and touch **emulation** in Playwright is the development check. It does not replace A1-T9 on real panels. | **Accepted** |

## 9. Canvas engine evaluation (ADR-004)

### 9.1 Requirements that drive the choice

- Thousands of freehand strokes per page, with smooth pan and zoom on weak classroom GPUs.
- Low-latency pen input with pressure support.
- Custom element types contributed by other modules: PDF pages, function graphs and teaching tool overlays.
- Coexistence with Three.js (3D) and DOM overlays (text editing, widgets).
- A permissive licence for commercial use.
- Full control of the document format. The format is our contract, not the library's.

### 9.2 Options

| Option | Rendering | Strengths | Weaknesses | Licence |
|---|---|---|---|---|
| **PixiJS v8** | WebGL / WebGPU | Best raw performance for many objects and large textures (PDF pages). Batching. Mature. Integrates cleanly as a pure renderer. | No built-in editing affordances (transform handles, text editing). We build selection, hit-testing and handles ourselves. Text needs care at high zoom. | MIT |
| **Konva** | Canvas 2D | Built-in hit-testing, drag, Transformer handles, react-konva. Fastest path to a working editor. | Per-node overhead. Performance degrades with many thousands of nodes unless caching and layering are tuned. CPU-bound on weak devices. | MIT |
| Fabric.js | Canvas 2D | A rich object model, editing controls, SVG import and export | The same CPU limits as Konva. Its object model tends to become the document model, which conflicts with our contract ownership. | MIT |
| tldraw SDK | DOM / SVG + Canvas | A complete whiteboard SDK with excellent UX | Its own document model and store. Production use requires a commercial licence key (verify current terms). Deep customisation means working inside its framework. | Proprietary/source-available |
| Excalidraw | Canvas 2D | Polished, MIT | An application component rather than an engine. Limited extension points for custom element renderers. A hand-drawn aesthetic. | MIT |
| Custom Canvas 2D | Canvas 2D | Full control, no dependencies | Builds everything, and has the same CPU ceiling as Konva | — |

### 9.3 Decision

Choose **PixiJS v8 as the renderer, with editing logic owned by our engine**. Hit-testing uses our own geometry and an `rbush` spatial index. Ink outlines come from `perfect-freehand`. Z-order uses `fractional-indexing`. All of these are MIT or CC0. Konva is the documented fallback.

The reasons:

1. Performance on weak hardware is the riskiest requirement, and GPU rendering addresses it.
2. We need our own document model and hit-testing regardless, so Konva's editing conveniences save less time than they first appear to.
3. Custom elements such as PDF page textures and graphs map naturally onto Pixi display objects.
4. The `Renderer` interface caps the cost of switching.

**Spike gate (A2-T1).** Build the same benchmark board in PixiJS and Konva: 5,000 and 10,000 strokes, 20 PDF-page-sized textures, pan, zoom and ink. Record fps, ink latency, memory and bundle size on a mid-range laptop and on the lowest-spec target device available. If PixiJS does not beat Konva meaningfully (≥ 1.5× fps under load) or shows blocking issues such as text quality or input latency, switch to Konva and update this ADR. The spike results go in `docs/modules/canvas-engine/renderer-spike.md`.

### 9.4 Spike result and hardware gate (recorded 2026-12-06)

Source: `docs/modules/canvas-engine/renderer-spike.md` and `docs/modules/canvas-engine/reports/phase-1.md` on `agent-2/canvas` (`0f8c0e5`). The measurements are agent-reported. The Architect reviewed the method and figures, and ran the branch's typecheck, lint and tests (170/170 pass). The Architect did not re-run the benchmark.

**Measured on D1** (Ryzen 7 6800H, integrated Radeon 680M, Chrome, 60 Hz; median of 3 runs; PixiJS figures use a render-group camera):

| Scenario | PixiJS v8 | Konva | Outcome |
|---|---|---|---|
| Pan and zoom, 5,000 strokes | 59.6 fps (vsync cap), render CPU 0.17 ms | 14.4 fps, 31.9 ms | ≥ 4.1× (a lower bound) |
| Pan and zoom, 10,000 strokes | 59.4 fps (cap), 0.21 ms | 7.0 fps, 63.9 ms | ≥ 8.5× (a lower bound) |
| 20 PDF-page-sized textures | 58.6 fps | 59.1 fps | Parity |
| Live ink, software-proxy latency p50 / p95 | 25.6 / 38.4 ms (whole stage redrawn per ink frame) | 9.2 / 16.3 ms (separate ink layer) | PixiJS worse in the spike's configuration |
| Text at 400 % | Soft (glyph texture scaled) | Crisp | PixiJS needs a mitigation |
| Bundle (gzip, lazy chunk) | 180.0 kB | 62.2 kB | Konva smaller |

A plain (non-render-group) PixiJS container fell to 35.2 fps at 10,000 strokes, so the render group is required.

**Recommendation recorded:** PixiJS v8 is the recommended renderer candidate. Konva remains the documented fallback. **ADR-004 stays Provisional** until the hardware gate below is met.

**Binding conditions for A2-T2** (these become A2-T2 acceptance criteria):

1. **Live ink on a dedicated layer.** The in-progress stroke renders on its own layer or canvas. Existing strokes are not redrawn on every ink frame. Software-proxy ink latency on D1 must be no worse than the Konva spike figure (p50 ≤ 9.2 ms, p95 ≤ 16.3 ms), measured with the spike method.
2. **Zoom-aware text.** Text is re-rasterised for the current zoom level (resolution = zoom × DPR, with hysteresis), or uses MSDF or the DOM overlay. It must be visually crisp at 400 % in the same comparison as spike §3.5.
3. **Hardware validation.** Live pen latency and overall performance must be validated on actual classroom-panel hardware before ADR-004 is confirmed.

**Evidence still outstanding:**

| Item | Status | What closes it |
|---|---|---|
| D2: an IFP-class or low-end device | **Not measured.** No device is available. | The spike rows from §3.3 and §3.4 run on the device, with three runs each and the hardware recorded. PixiJS must still meet the 1.5× rule or hold ≥ 55 fps at 5,000 strokes, with no WebGL driver blocker. |
| Real pen latency | **Not measured** | A high-speed-camera measurement (pen tip to pixel) on panel hardware, for PixiJS with condition 1 applied |
| Memory | **Invalid.** The heap was shared across iframe runs. | One fresh tab per run, on D1 and D2 |
| PixiJS with conditions 1 and 2 applied | **Not measured** | The re-measured ink-latency and text rows |

**Gate (product owner decision, 2026-12-06):** A2-T2 **proceeds without hardware**, on PixiJS, with conditions 1 and 2 as acceptance criteria and ADR-025 device support. Condition 3 and the D2 rows stay open. ADR-004 is not recorded as Accepted, and nothing is called production-ready, until they pass on real panel hardware (A1-T9). If D2 shows WebGL underperforming Canvas 2D on panel hardware, this ADR switches to Konva. The renderer-independent engine core keeps that switch confined to the renderer adapter and `RenderContext`.

**A2-T2 review (2026-12-06, PR #4):**
- **Ink-latency criterion restated as a paired comparison.** The absolute spike figure varies between sessions: Konva itself measured 8.9 / 16.4 ms in the A2-T2 session. The criterion is now: PixiJS production ink latency, p50 and p95, no worse than Konva's figures **measured in the same session** with the spike method. On that basis the first A2-T2 measurement (9.7 / 16.7 vs 8.9 / 16.4) **does not meet it**, and A2-T2 is not Done until it does. **Re-measured (cb10f34, live ink on a `desynchronized` Canvas 2D layer, agent-reported):** median of 6 paired runs 8.65 / 16.3 vs 8.7 / 16.4 ms. Five of six pairs met. Pair 4 missed (p95 19.2 ms, caused by one 167 ms main-thread stall outside the renderer, cause not identified). **The criterion is met on the median.** The unexplained stall is tracked as a follow-up: instrument long tasks with the Long Tasks API and identify the cause before A1-T4 merges. Still not measured: `pointerrawupdate` and predicted events, because the synthetic bench cannot exercise them; they need real-pen testing.
- **Document size limit.** The 5 MiB per-document limit (schema LIMITS, `board_document.content_bytes`) stays for v1. At the spike's stroke density (about 1 kB per stroke) that allows about 5,000 strokes per board across all pages, which is the engine's target scale. Renderer stress at 10,000 strokes is measured by driving the renderer directly, not through `EngineCore`. Raising the limit, or a more compact point encoding, needs a `contract-change` backed by measured real-board sizes (risk R12).
