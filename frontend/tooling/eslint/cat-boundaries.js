/**
 * Local ESLint plugin enforcing frontend module boundaries
 * (ADR-002, docs/architecture/module-boundaries.md §2).
 *
 * Rule `cat-boundaries/imports` checks static imports, re-exports, dynamic `import()`
 * with a string literal and `require()`. It reports:
 *   1. deep imports: any `@cat/<pkg>/<subpath>` whose subpath is not declared in that
 *      package's `exports` (for example `@cat/canvas-engine/src/x`);
 *   2. imports of a workspace package that the importing package may not depend on,
 *      with a dedicated message when one feature package imports another;
 *   3. relative imports that leave the importing package's directory.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLOWED_IMPORTS, FEATURE_PACKAGES } from './dependency-rules.js';

const WORKSPACE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PACKAGE_GROUPS = ['apps', 'packages'];

/** @typedef {{ name: string, dir: string, exportSubpaths: Set<string> }} WorkspacePackage */

/** @returns {WorkspacePackage[]} */
function loadWorkspacePackages() {
  /** @type {WorkspacePackage[]} */
  const result = [];
  for (const group of PACKAGE_GROUPS) {
    const groupDir = path.join(WORKSPACE_ROOT, group);
    if (!existsSync(groupDir)) continue;
    for (const entry of readdirSync(groupDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(groupDir, entry.name);
      const manifestPath = path.join(dir, 'package.json');
      if (!existsSync(manifestPath)) continue;
      /** @type {{ name?: string, exports?: unknown }} */
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
      if (!manifest.name) continue;
      const exportSubpaths = new Set(
        manifest.exports && typeof manifest.exports === 'object'
          ? Object.keys(manifest.exports).filter((key) => key.startsWith('.'))
          : ['.'],
      );
      result.push({ name: manifest.name, dir, exportSubpaths });
    }
  }
  return result;
}

const PACKAGES = loadWorkspacePackages();

/** Windows paths are case-insensitive (drive letters especially), so compare them lowercased. */
const normalise =
  process.platform === 'win32'
    ? (/** @type {string} */ p) => path.resolve(p).toLowerCase()
    : (/** @type {string} */ p) => path.resolve(p);

/** @param {string} child @param {string} parentDir */
const isInside = (child, parentDir) => normalise(child).startsWith(normalise(parentDir) + path.sep);

/** @param {string} filename */
function packageForFile(filename) {
  return PACKAGES.find((pkg) => isInside(filename, pkg.dir));
}

/**
 * Splits `@cat/name/sub/path` into the package name and its export subpath (`./sub/path`).
 * @param {string} source
 */
function parseScopedSpecifier(source) {
  const match = /^(@cat\/[^/]+)(\/.*)?$/.exec(source);
  if (!match || !match[1]) return undefined;
  return { name: match[1], subpath: match[2] ? `.${match[2]}` : '.' };
}

/** @param {readonly string[]} list @param {string} item */
const includes = (list, item) => list.includes(item);

/** @type {import('eslint').Rule.RuleModule} */
const importsRule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Enforce frontend module boundaries (docs/architecture/module-boundaries.md §2)',
    },
    schema: [],
    messages: {
      deepImport:
        "Deep import '{{source}}' is forbidden. Import from the public entry point instead (allowed: {{allowed}}).",
      featureToFeature:
        "Feature package '{{from}}' must not import feature package '{{name}}'. Features are composed by the shell (apps/web) through routes, slots or canvas plugins.",
      disallowedDependency:
        "'{{from}}' may not import '{{name}}'. Allowed internal imports: {{allowed}} (module-boundaries §2).",
      relativeEscape:
        "Relative import '{{source}}' leaves package '{{from}}'. Import other packages by name through their public entry point.",
    },
  },
  create(context) {
    const filename = context.filename;
    const fromPkg = packageForFile(filename);

    /** @param {import('estree').Node} node @param {string} source */
    function check(node, source) {
      if (source.startsWith('.')) {
        if (!fromPkg) return;
        const target = path.resolve(path.dirname(filename), source);
        if (normalise(target) !== normalise(fromPkg.dir) && !isInside(target, fromPkg.dir)) {
          context.report({
            node,
            messageId: 'relativeEscape',
            data: { source, from: fromPkg.name },
          });
        }
        return;
      }

      const spec = parseScopedSpecifier(source);
      if (!spec) return;
      const targetPkg = PACKAGES.find((pkg) => pkg.name === spec.name);

      if (targetPkg && !targetPkg.exportSubpaths.has(spec.subpath)) {
        const allowed = [...targetPkg.exportSubpaths]
          .map((sub) => (sub === '.' ? spec.name : `${spec.name}${sub.slice(1)}`))
          .join(', ');
        context.report({ node, messageId: 'deepImport', data: { source, allowed } });
        return;
      }

      if (!fromPkg) return;
      const allowedDeps = ALLOWED_IMPORTS[fromPkg.name];
      if (allowedDeps === null || allowedDeps === undefined) return;
      if (includes(allowedDeps, spec.name)) return;

      if (includes(FEATURE_PACKAGES, fromPkg.name) && includes(FEATURE_PACKAGES, spec.name)) {
        context.report({
          node,
          messageId: 'featureToFeature',
          data: { from: fromPkg.name, name: spec.name },
        });
        return;
      }
      context.report({
        node,
        messageId: 'disallowedDependency',
        data: {
          from: fromPkg.name,
          name: spec.name,
          allowed: allowedDeps.length > 0 ? allowedDeps.join(', ') : 'none',
        },
      });
    }

    /** @param {import('estree').Node | null | undefined} sourceNode @param {import('estree').Node} node */
    function checkLiteral(sourceNode, node) {
      if (sourceNode && sourceNode.type === 'Literal' && typeof sourceNode.value === 'string') {
        check(node, sourceNode.value);
      }
    }

    return {
      ImportDeclaration: (node) => checkLiteral(node.source, node),
      ExportNamedDeclaration: (node) => checkLiteral(node.source, node),
      ExportAllDeclaration: (node) => checkLiteral(node.source, node),
      ImportExpression: (node) => checkLiteral(node.source, node),
      CallExpression: (node) => {
        if (node.callee.type !== 'Identifier' || node.callee.name !== 'require') return;
        const first = node.arguments[0];
        checkLiteral(first && first.type !== 'SpreadElement' ? first : null, node);
      },
    };
  },
};

/** @type {import('eslint').ESLint.Plugin} */
const plugin = {
  meta: { name: 'cat-boundaries' },
  rules: { imports: importsRule },
};

export default plugin;
