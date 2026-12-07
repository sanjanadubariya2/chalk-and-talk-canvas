import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});

// findBy* and waitFor give up after 1 s by default, which a loaded CI machine can exceed between
// two renders. 3 s keeps them well inside the test timeout (vitest.config.ts).
configure({ asyncUtilTimeout: 3_000 });

const noop = (): void => undefined;

// jsdom lacks a few browser APIs that the Radix primitives in @cat/ui call. Minimal stand-ins only.
if (typeof window !== 'undefined') {
  window.ResizeObserver ??= class {
    observe = noop;
    unobserve = noop;
    disconnect = noop;
  };
  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: noop,
      removeEventListener: noop,
      addListener: noop,
      removeListener: noop,
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= noop;
  Element.prototype.scrollIntoView ??= noop;
}
