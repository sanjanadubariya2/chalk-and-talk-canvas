// Internationalisation lint rules (A1-T15, owner: Agent 1).
//
// cat-i18n/no-literal-ui-text   UI text must come from the message catalogue (`t('id')`), not be
//                               written into JSX. Flags JSX text and literal strings in props that
//                               people read or hear (aria-label, title, placeholder, label, …).
// cat-i18n/logical-classes      Layout must survive right-to-left languages: Tailwind classes use
//                               logical sides (ms-/me-, ps-/pe-, start-/end-, border-s, rounded-s,
//                               text-start) instead of left and right.

const LETTER = /\p{L}/u;

/** Props whose string value is read or announced to the teacher. */
export const UI_TEXT_PROPS = new Set([
  'aria-label',
  'aria-description',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
  'alt',
  'title',
  'placeholder',
  'label',
  'legend',
  'hint',
  'description',
  'tooltip',
  'message',
  'content',
  'altText',
]);

/**
 * ESLint's JSX nodes are not part of the estree types, so AST nodes here are typed loosely.
 * @typedef {any} AstNode
 */

/** @param {AstNode} node @returns {string | null} */
function literalText(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral')
    return node.quasis.map((/** @type {AstNode} */ q) => q.value.cooked ?? '').join(' ');
  if (node.type === 'JSXExpressionContainer') return literalText(node.expression);
  if (node.type === 'ConditionalExpression') {
    return [literalText(node.consequent), literalText(node.alternate)].filter(Boolean).join(' ');
  }
  if (node.type === 'LogicalExpression') return literalText(node.right);
  return null;
}

/** @type {import('eslint').Rule.RuleModule} */
const noLiteralUiText = {
  meta: {
    type: 'problem',
    docs: { description: 'UI text comes from the message catalogue (A1-T15)' },
    schema: [],
    messages: {
      text: 'Put this text in the English catalogue and render it with t(…) (A1-T15): "{{text}}".',
      prop: 'The {{prop}} text must come from the catalogue via t(…) (A1-T15): "{{text}}".',
    },
  },
  create(context) {
    return {
      /** @param {AstNode} node */
      JSXText(node) {
        const text = node.value.trim();
        if (text && LETTER.test(text)) {
          context.report({ node, messageId: 'text', data: { text: text.slice(0, 40) } });
        }
      },
      /** @param {AstNode} node */
      JSXExpressionContainer(node) {
        if (node.parent?.type === 'JSXAttribute') return;
        const text = literalText(node.expression)?.trim();
        if (text && LETTER.test(text)) {
          context.report({ node, messageId: 'text', data: { text: text.slice(0, 40) } });
        }
      },
      /** @param {AstNode} node */
      JSXAttribute(node) {
        const name = node.name.type === 'JSXIdentifier' ? node.name.name : null;
        if (!name || !UI_TEXT_PROPS.has(name)) return;
        const text = literalText(node.value)?.trim();
        if (text && LETTER.test(text)) {
          context.report({
            node,
            messageId: 'prop',
            data: { prop: name, text: text.slice(0, 40) },
          });
        }
      },
    };
  },
};

/* ---------- logical-classes ---------- */

/** @type {{ re: RegExp, fix: (m: RegExpExecArray) => string }[]} */
const PHYSICAL = [
  {
    re: /^(-?)(m|p|scroll-m|scroll-p)([lr])-(.+)$/,
    fix: (m) => `${m[1]}${m[2]}${m[3] === 'l' ? 's' : 'e'}-${m[4]}`,
  },
  {
    re: /^(-?)(left|right)-(.+)$/,
    fix: (m) => `${m[1]}${m[2] === 'left' ? 'start' : 'end'}-${m[3]}`,
  },
  { re: /^border-([lr])(-.+)?$/, fix: (m) => `border-${m[1] === 'l' ? 's' : 'e'}${m[2] ?? ''}` },
  {
    re: /^rounded-([lr]|tl|tr|bl|br)(-.+)?$/,
    fix: (m) => `rounded-${ROUNDED[m[1] ?? 'l']}${m[2] ?? ''}`,
  },
  { re: /^text-(left|right)$/, fix: (m) => `text-${m[1] === 'left' ? 'start' : 'end'}` },
  {
    re: /^(float|clear)-(left|right)$/,
    fix: (m) => `${m[1]}-${m[2] === 'left' ? 'start' : 'end'}`,
  },
];

/** @type {Record<string, string>} */
const ROUNDED = { l: 's', r: 'e', tl: 'ss', tr: 'se', bl: 'es', br: 'ee' };

/** Centring with left-1/2 plus a translate is direction-neutral, so it is allowed. */
const CENTRING = /^(-?)(left|right)-1\/2$/;

/**
 * The logical replacement for a physical class token, or null when the token is fine.
 * @param {string} token
 * @returns {string | null}
 */
export function logicalReplacement(token) {
  const at = token.lastIndexOf(':');
  const variant = at >= 0 ? token.slice(0, at + 1) : '';
  const rest = at >= 0 ? token.slice(at + 1) : token;
  const important = rest.startsWith('!') ? '!' : '';
  const utility = rest.slice(important.length);
  if (CENTRING.test(utility)) return null;
  for (const { re, fix } of PHYSICAL) {
    const m = re.exec(utility);
    if (m) return `${variant}${important}${fix(m)}`;
  }
  return null;
}

const CLASS_HOLDER = /(^|_)?(class|classes|classname)$/i;

/** @type {import('eslint').Rule.RuleModule} */
const logicalClasses = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Tailwind classes use logical sides so layouts work right to left (A1-T15)',
    },
    schema: [],
    messages: {
      physical:
        'Use "{{fix}}" instead of "{{token}}" so the layout mirrors in right-to-left languages (A1-T15).',
    },
  },
  create(context) {
    /** @param {AstNode} node @param {string} value */
    function checkString(node, value) {
      for (const token of value.split(/\s+/)) {
        const fix = token && logicalReplacement(token);
        if (fix) context.report({ node, messageId: 'physical', data: { token, fix } });
      }
    }
    /** @param {AstNode} node @returns {void} */
    function walk(node) {
      if (!node) return;
      switch (node.type) {
        case 'Literal':
          if (typeof node.value === 'string') checkString(node, node.value);
          return;
        case 'TemplateLiteral':
          node.quasis.forEach((/** @type {AstNode} */ q) => checkString(q, q.value.cooked ?? ''));
          node.expressions.forEach(walk);
          return;
        case 'JSXExpressionContainer':
          return walk(node.expression);
        case 'ConditionalExpression':
          walk(node.consequent);
          return walk(node.alternate);
        case 'LogicalExpression':
        case 'BinaryExpression':
          walk(node.left);
          return walk(node.right);
        case 'ArrayExpression':
          return node.elements.forEach(walk);
        case 'ObjectExpression':
          return node.properties.forEach(
            (/** @type {AstNode} */ p) => p.type === 'Property' && walk(p.value),
          );
        case 'CallExpression':
          return node.arguments.forEach(walk);
        default:
          return;
      }
    }
    return {
      /** @param {AstNode} node */
      JSXAttribute(node) {
        if (node.name.type === 'JSXIdentifier' && /^(className|class)$/.test(node.name.name)) {
          walk(node.value);
        }
      },
      /** @param {AstNode} node */
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && /^(cn|clsx|cva)$/.test(node.callee.name)) {
          if (node.parent?.type === 'JSXExpressionContainer') return; // reached through className
          node.arguments.forEach(walk);
        }
      },
      /** @param {AstNode} node */
      VariableDeclarator(node) {
        if (node.id.type === 'Identifier' && CLASS_HOLDER.test(node.id.name)) walk(node.init);
        // Records of class strings, such as `const variants: Record<…, string> = { … }`.
        if (
          node.id.type === 'Identifier' &&
          /^(variants|sizes|tones|widths|styles)$/.test(node.id.name)
        ) {
          walk(node.init);
        }
      },
    };
  },
};

/** @type {import('eslint').ESLint.Plugin} */
const plugin = {
  meta: { name: 'cat-i18n' },
  rules: { 'no-literal-ui-text': noLiteralUiText, 'logical-classes': logicalClasses },
};

export default plugin;
