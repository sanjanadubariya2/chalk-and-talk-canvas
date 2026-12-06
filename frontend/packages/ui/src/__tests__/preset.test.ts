// @vitest-environment node
/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const presetUrl = new URL('../tailwind.css', import.meta.url);
const preset = readFileSync(presetUrl, 'utf8');
const sources = [...preset.matchAll(/^@source\s+'([^']+)';/gm)].map((m) => m[1] ?? '');

describe('Tailwind preset class sources', () => {
  it('declares the packages and apps directories', () => {
    expect(sources).toEqual(['../..', '../../../apps']);
  });

  // A wildcard segment such as '../../*/src' contains "/*", which Tailwind's CSS parser reads as a
  // comment opener. The source then matches nothing and every class used only in a package is dropped.
  it.each(sources)('%s has no wildcard', (src) => {
    expect(src).not.toContain('*');
  });

  it.each(sources)('%s points at an existing directory', (src) => {
    expect(existsSync(fileURLToPath(new URL(src, presetUrl)))).toBe(true);
  });
});
