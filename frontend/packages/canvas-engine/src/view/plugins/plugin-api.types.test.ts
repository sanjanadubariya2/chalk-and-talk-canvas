// @vitest-environment node
/**
 * Compile-time checks of the plugin API types (plugin-api.md). The sample plugin
 * (`test-support/sample-plugin.ts`) is written against the public entry points only; the runtime
 * contract test is `plugin-contract.test.ts`.
 */
import { describe, expect, expectTypeOf, it } from 'vitest';
import { ElementSchema } from '@cat/contracts';
import type { CanvasElement } from '../../model/types';
import type { DataSchema, ElementOperation } from '../../plugins/plugin-api';
import { dial, dialPlugin } from '../test-support/sample-plugin';
import type { CanvasPlugin } from './plugin-api';

describe('plugin API types', () => {
  it('the sample plugin with one element and one tool type-checks against public types', () => {
    expectTypeOf(dialPlugin).toExtend<CanvasPlugin>();
    expect(dialPlugin.elementTypes?.map((d) => d.customType)).toEqual(['sample/dial']);
    expect(dial.dataSchema.safeParse({ value: 3, max: 10 }).success).toBe(true);
    expect(dial.dataSchema.safeParse({ value: 30, max: 10 }).success).toBe(false);
    expect(dial.migrate?.({ value: 3 }, 1)).toEqual({ value: 3, max: 10 });
  });

  it('a Zod schema satisfies DataSchema without the engine depending on Zod', () => {
    expectTypeOf(ElementSchema).toExtend<DataSchema<CanvasElement>>();
  });

  it('element operations have the shape of Agent 6 ProposalOperation', () => {
    expectTypeOf<{ op: 'delete'; id: string }>().toExtend<ElementOperation>();
    expectTypeOf<{
      op: 'update';
      id: string;
      patch: Record<string, unknown>;
    }>().toExtend<ElementOperation>();
  });
});
