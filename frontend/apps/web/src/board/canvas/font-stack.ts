import { defaultFontStack, type FontStackResolver } from '@cat/canvas-engine/view';
import { handwritingFontStack, handwritingRegistry, type HandwritingRegistry } from '@cat/ui';

/**
 * The board's font stacks (A2-T6, ADR-016): handwriting and cursive text use the bundled fonts of
 * the `@cat/ui` handwriting registry (the element's `handwritingStyle`, else the default for the
 * locale); other families use the engine's built-in stacks. Rendering and hit-testing share it.
 */
export function createBoardFontStack(
  registry: HandwritingRegistry = handwritingRegistry,
  locale?: string,
): FontStackResolver {
  return (family, handwritingStyle) =>
    family === 'handwriting' || family === 'cursive'
      ? handwritingFontStack(registry.resolve(family, handwritingStyle, locale))
      : defaultFontStack(family);
}
