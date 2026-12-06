# Renderer spike (A2-T1): THROWAWAY

Benchmark for ADR-004 (PixiJS v8 vs Konva). It is not part of the `@cat/canvas-engine` build, typecheck or tests. It has no `package.json` or lockfile of its own: `pixi.js`, `konva` and `perfect-freehand` are canvas-engine devDependencies, and `vite` comes from the workspace root. Delete or archive it after the Architect records the ADR-004 decision.

Method, results and reproduction steps: `docs/modules/canvas-engine/renderer-spike.md`.

```
pnpm --filter @cat/canvas-engine spike:bundle-size
pnpm --filter @cat/canvas-engine spike:build
pnpm --filter @cat/canvas-engine spike:preview   # http://127.0.0.1:4789/
```
