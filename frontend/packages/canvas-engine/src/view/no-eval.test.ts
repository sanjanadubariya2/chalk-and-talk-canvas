import { AbstractRenderer, unsafeEvalSupported } from 'pixi.js';
import { describe, expect, it } from 'vitest';
// The renderer module installs PixiJS's no-eval shader and uniform sync (`pixi.js/unsafe-eval`).
import './pixi-renderer';

describe('PixiJS without eval (CSP without unsafe-eval, CR from #140)', () => {
  it('lets renderers start when the page forbids new Function', () => {
    const original = globalThis.Function;
    // What a CSP without 'unsafe-eval' does to `new Function(...)`.
    globalThis.Function = function blocked() {
      throw new EvalError('Refused to evaluate a string as JavaScript (CSP)');
    } as unknown as FunctionConstructor;
    try {
      expect(unsafeEvalSupported()).toBe(false);
      const check = (AbstractRenderer.prototype as unknown as { _unsafeEvalCheck(): void })
        ._unsafeEvalCheck;
      expect(() => check.call({})).not.toThrow();
    } finally {
      globalThis.Function = original;
    }
  });
});
