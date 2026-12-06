# @cat/api-client

**Owner:** Agent 1 (Shell and design system)

Will hold `apiFetch` (CSRF, problem+json errors, 401 handling), the QueryClient factory, query key conventions and generated OpenAPI types (A1-T5, A1-T3). In A1-T1 it is an empty skeleton with no exports.

Public entry point: `src/index.ts`. May import only `@cat/contracts`.
