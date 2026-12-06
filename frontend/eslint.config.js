// ESLint flat config for the whole frontend workspace (owner: Agent 1).
// Feature agents request changes through docs/agent-tasks/change-requests.md.
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import catBoundaries from './tooling/eslint/cat-boundaries.js';

// ADR-011: Radix is an implementation detail of @cat/ui. Shared by every no-restricted-imports
// block below, because a later flat-config block replaces the rule's options rather than merging them.
const RADIX_ONLY_IN_UI = {
  regex: '^(radix-ui|@radix-ui/.+)(/.*)?$',
  message:
    'Radix is only used inside @cat/ui (ADR-011). Import the component from @cat/ui, or request it from Agent 1.',
};

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'e2e/test-results/**',
      'e2e/playwright-report/**',
      'e2e/blob-report/**',
      // Throwaway renderer benchmarks (A2-T1 spike, CR-A2-3): not product code, never shipped.
      // Matches .prettierignore.
      'packages/*/spike/**',
    ],
  },
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...tseslint.configs.stylistic,
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser },
    },
    plugins: { 'cat-boundaries': catBoundaries },
    rules: {
      'cat-boundaries/imports': 'error',
      // A1-T12: the design prototype under docs/ is a reference only, never imported.
      'cat-boundaries/no-prototype': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    files: ['**/*.tsx'],
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['error', { allowConstantExport: true }],
    },
  },
  {
    // ADR-011: Radix is an implementation detail of @cat/ui. Everything else uses @cat/ui components.
    files: ['**/*.{js,mjs,cjs,ts,tsx}'],
    ignores: ['packages/ui/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [RADIX_ONLY_IN_UI] }],
    },
  },
  {
    // CR-A2-4: the canvas-engine core (src/ outside src/view/) stays renderer-independent:
    // no React, no PixiJS or Konva, and no import of the view layer (A2-T2, engine-architecture §1).
    files: ['packages/canvas-engine/src/**/*.{js,mjs,cjs,ts,tsx}'],
    ignores: ['packages/canvas-engine/src/view/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            RADIX_ONLY_IN_UI,
            {
              regex: '^(react|react-dom|pixi\\.js|konva)(/.*)?$',
              message:
                'The canvas-engine core is renderer-independent (CR-A2-4): React, PixiJS and Konva belong in src/view/.',
            },
            {
              regex: '^\\.{1,2}/(.+/)?view(/.*)?$',
              message:
                'The canvas-engine core must not import the view layer (CR-A2-4). The view depends on the core, never the reverse.',
            },
          ],
        },
      ],
    },
  },
  {
    // Node-side files: tooling, configs and Playwright specs.
    files: ['*.{js,ts}', 'tooling/**', 'e2e/**', 'apps/*/vite.config.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  prettier,
);
