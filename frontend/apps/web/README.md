# @cat/web

**Owner:** Agent 1 (Shell and design system)

The shell application (React, TypeScript strict, Vite, Tailwind via `@cat/ui/tailwind.css`). In A1-T1 it renders a single landing page; routing, providers and layout arrive in A1-T5.

## Backend proxy

The dev (`pnpm dev`, port 5173) and preview (port 4173) servers forward `/api` and `/actuator` to `API_PROXY_TARGET` (default `http://localhost:8080`). Set it in `frontend/.env` (see `frontend/.env.example`) or the shell environment. It is read only by `vite.config.ts` and never reaches browser code.
