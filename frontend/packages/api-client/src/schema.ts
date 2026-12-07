/**
 * Types generated from contracts/openapi/openapi.json (`pnpm gen:api`, A1-T3). The export marks
 * response properties as optional because it carries no `required` lists, so the domain types
 * below make them required and the parsers check them at runtime.
 */
import type { components, paths } from './generated/openapi';

export type { components, paths };
export type Schemas = components['schemas'];
