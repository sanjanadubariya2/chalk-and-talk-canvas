/**
 * Expressions in x for the function graph, compiled with the calculator's own tokenizer and
 * parser: no `eval`, no `Function`, no dynamic code. The source is untrusted (plugin-api.md §1.6),
 * so its length and size are bounded before anything is evaluated.
 */
import {
  FUNCTION_ARITY,
  evaluateTree,
  parse,
  type CalcError,
  type ExpressionNode,
} from '../calculator';
import { CalcFailure } from '../calculator/errors';
import { err, ok, type Result } from '../shared/result';

export const GRAPH_EXPRESSION_LIMITS = {
  /** Characters in one expression. */
  maxLength: 200,
  /** Nodes in its syntax tree, which bounds the work per sample. */
  maxNodes: 200,
} as const;

/** y as a function of x. Returns NaN where the function is undefined, such as sqrt(-1). */
export type GraphFunction = (x: number) => number;

/** Names an expression may use. Everything else is an error, so the meaning is unambiguous. */
const ALLOWED_NAMES = new Set(['x', 'pi', 'e']);

/** A leading "y =" is allowed, as teachers write it: "y = 2x + 1". */
export function stripYEquals(source: string): string {
  return source.replace(/^\s*y\s*=/, '');
}

function check(node: ExpressionNode, budget: { nodes: number }): void {
  if (--budget.nodes < 0) {
    throw new CalcFailure({ kind: 'syntax', message: 'Expression is too long' });
  }
  switch (node.kind) {
    case 'number':
      return;
    case 'ident':
      if (!ALLOWED_NAMES.has(node.name)) {
        throw new CalcFailure({
          kind: 'unknown-identifier',
          message: `Unknown name "${node.name}"; use x, pi or e`,
          position: node.pos,
        });
      }
      return;
    case 'negate':
    case 'postfix':
      check(node.operand, budget);
      return;
    case 'binary':
      check(node.left, budget);
      check(node.right, budget);
      return;
    case 'call': {
      const arity = Object.hasOwn(FUNCTION_ARITY, node.name)
        ? FUNCTION_ARITY[node.name]
        : undefined;
      if (!arity) {
        throw new CalcFailure({
          kind: 'unknown-identifier',
          message: `Unknown function "${node.name}"`,
          position: node.pos,
        });
      }
      if (!arity.includes(node.args.length)) {
        throw new CalcFailure({
          kind: 'wrong-arity',
          message: `${node.name} takes ${arity.join(' or ')} value${arity.length === 1 && arity[0] === 1 ? '' : 's'}`,
          position: node.pos,
        });
      }
      for (const arg of node.args) check(arg, budget);
      return;
    }
  }
}

/**
 * Compiles `source` (an expression in x, optionally starting "y =") into a function. Angles are
 * in radians. Returns a typed error for malformed input, unknown names or a too-long expression.
 */
export function compileGraphExpression(source: string): Result<GraphFunction, CalcError> {
  if (source.length > GRAPH_EXPRESSION_LIMITS.maxLength) {
    return err({
      kind: 'syntax',
      message: `Use at most ${GRAPH_EXPRESSION_LIMITS.maxLength} characters`,
    });
  }
  let tree: ExpressionNode;
  try {
    tree = parse(stripYEquals(source));
    check(tree, { nodes: GRAPH_EXPRESSION_LIMITS.maxNodes });
  } catch (e) {
    if (e instanceof CalcFailure) return err(e.calcError);
    return err({ kind: 'syntax', message: 'Expression is too deeply nested' });
  }
  return ok((x: number) => {
    const r = evaluateTree(tree, { angleMode: 'rad', variables: { x } });
    return r.ok ? r.value : Number.NaN;
  });
}
