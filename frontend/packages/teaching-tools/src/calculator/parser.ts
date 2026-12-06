import { fail } from './errors';
import { FUNCTION_ARITY } from './functions';
import { tokenize, type Token } from './tokenizer';

export type BinaryOperator = '+' | '-' | '*' | '/' | '^';

export type Node =
  | { readonly kind: 'number'; readonly value: number; readonly pos: number }
  | { readonly kind: 'ident'; readonly name: string; readonly pos: number }
  | { readonly kind: 'negate'; readonly operand: Node; readonly pos: number }
  | {
      readonly kind: 'binary';
      readonly op: BinaryOperator;
      readonly left: Node;
      readonly right: Node;
      readonly pos: number;
    }
  | {
      readonly kind: 'postfix';
      readonly op: '!' | '%';
      readonly operand: Node;
      readonly pos: number;
    }
  | {
      readonly kind: 'call';
      readonly name: string;
      readonly args: readonly Node[];
      readonly pos: number;
    };

/**
 * Recursive-descent parser. Grammar, lowest precedence first:
 *
 *   expression     := additive
 *   additive       := multiplicative (("+" | "-") multiplicative)*
 *   multiplicative := unary (("*" | "/") unary | <implicit ×> unary)*
 *   unary          := ("-" | "+") unary | power
 *   power          := postfix ("^" unary)?          right-associative; 2^-1 is allowed
 *   postfix        := primary ("!" | "%")*
 *   primary        := number | ident | ident "(" args ")" | "(" expression ")" | "√" postfix
 *
 * Consequences: -2^2 = -4, 2^3^2 = 512, 3!^2 = 36, -3! = -6, 6/2(1+2) = 9.
 * Implicit multiplication applies before an identifier, "(" or "√" (2π, 2(3), (1)(2), 3√4),
 * but never before a bare number, so "2 3" and "(2)3" are syntax errors.
 *
 * Throws `CalcFailure`; use `evaluateExpression` for a non-throwing API.
 */
export function parse(source: string): Node {
  const tokens = tokenize(source);
  if (tokens.length === 0) fail('empty', 'Enter an expression');
  let index = 0;
  const endPos = source.length;

  const peek = (): Token | undefined => tokens[index];

  function expect(type: Token['type'], message: string): void {
    const t = peek();
    if (t?.type !== type) fail('syntax', message, t ? t.pos : endPos);
    index++;
  }

  function additive(): Node {
    let left = multiplicative();
    for (let t = peek(); t?.type === 'op' && (t.op === '+' || t.op === '-'); t = peek()) {
      index++;
      left = { kind: 'binary', op: t.op, left, right: multiplicative(), pos: t.pos };
    }
    return left;
  }

  function multiplicative(): Node {
    let left = unary();
    for (;;) {
      const t = peek();
      if (t?.type === 'op' && (t.op === '*' || t.op === '/')) {
        index++;
        left = { kind: 'binary', op: t.op, left, right: unary(), pos: t.pos };
      } else if (t && (t.type === 'ident' || t.type === 'lparen' || t.type === 'sqrt')) {
        left = { kind: 'binary', op: '*', left, right: unary(), pos: t.pos };
      } else {
        return left;
      }
    }
  }

  function unary(): Node {
    const t = peek();
    if (t?.type === 'op' && (t.op === '-' || t.op === '+')) {
      index++;
      const operand = unary();
      return t.op === '-' ? { kind: 'negate', operand, pos: t.pos } : operand;
    }
    return power();
  }

  function power(): Node {
    const base = postfix();
    const t = peek();
    if (t?.type === 'op' && t.op === '^') {
      index++;
      return { kind: 'binary', op: '^', left: base, right: unary(), pos: t.pos };
    }
    return base;
  }

  function postfix(): Node {
    let operand = primary();
    for (let t = peek(); t?.type === 'op' && (t.op === '!' || t.op === '%'); t = peek()) {
      index++;
      operand = { kind: 'postfix', op: t.op, operand, pos: t.pos };
    }
    return operand;
  }

  function primary(): Node {
    const t = peek();
    if (!t) return fail('syntax', 'Expression is incomplete', endPos);
    switch (t.type) {
      case 'number':
        index++;
        return { kind: 'number', value: t.value, pos: t.pos };
      case 'sqrt':
        index++;
        return { kind: 'call', name: 'sqrt', args: [postfix()], pos: t.pos };
      case 'lparen': {
        index++;
        const inner = additive();
        expect('rparen', 'Missing closing parenthesis');
        return inner;
      }
      case 'ident': {
        index++;
        if (peek()?.type !== 'lparen') {
          if (t.name in FUNCTION_ARITY)
            fail('syntax', `${t.name} needs brackets, e.g. ${t.name}(30)`, t.pos);
          return { kind: 'ident', name: t.name, pos: t.pos };
        }
        index++;
        const args: Node[] = [];
        if (peek()?.type !== 'rparen') {
          args.push(additive());
          while (peek()?.type === 'comma') {
            index++;
            args.push(additive());
          }
        }
        expect('rparen', `Missing closing parenthesis for ${t.name}(`);
        return { kind: 'call', name: t.name, args, pos: t.pos };
      }
      case 'rparen':
        return fail('syntax', 'Unexpected closing parenthesis', t.pos);
      case 'comma':
        return fail('syntax', 'Unexpected comma', t.pos);
      case 'op':
        return fail('syntax', `Unexpected "${t.op}"`, t.pos);
    }
  }

  const tree = additive();
  const trailing = peek();
  if (trailing) {
    if (trailing.type === 'rparen') fail('syntax', 'Unexpected closing parenthesis', trailing.pos);
    if (trailing.type === 'number') fail('syntax', 'Missing operator before number', trailing.pos);
    fail('syntax', 'Unexpected input', trailing.pos);
  }
  return tree;
}
