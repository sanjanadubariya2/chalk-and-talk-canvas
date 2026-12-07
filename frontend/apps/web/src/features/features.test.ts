import { describe, expect, it } from 'vitest';
import { CAPABILITIES_FIXTURE, withFeatures } from '../test/render-app';
import { ALL_OFF, clientFlagsFromEnv, resolveFlags } from './features';

describe('feature flags', () => {
  it('are all off until capabilities load, or when they fail', () => {
    expect(resolveFlags(undefined, { speech: true, teachingTools: true })).toEqual(ALL_OFF);
    expect(Object.values(ALL_OFF).every((v) => v === false)).toBe(true);
  });

  it('take ai, sharing, curriculum and pdfImport from capabilities and the rest from the client', () => {
    expect(
      resolveFlags(withFeatures({ ai: true }), { speech: false, teachingTools: true }),
    ).toEqual({
      ai: true,
      sharing: false,
      speech: false,
      teachingTools: true,
      curriculum: false,
      pdfImport: false,
    });
    expect(
      resolveFlags(withFeatures({ curriculum: true, pdfImport: true }), {
        speech: false,
        teachingTools: false,
      }),
    ).toEqual({ ...ALL_OFF, curriculum: true, pdfImport: true });
    expect(resolveFlags(CAPABILITIES_FIXTURE, { speech: false, teachingTools: false })).toEqual(
      ALL_OFF,
    );
  });

  it('keep speech off unless explicitly enabled (ADR-024)', () => {
    expect(clientFlagsFromEnv({})).toEqual({ speech: false, teachingTools: false });
    expect(
      clientFlagsFromEnv({ VITE_FEATURE_SPEECH: '1', VITE_FEATURE_TEACHING_TOOLS: 'true' }),
    ).toEqual({
      speech: false,
      teachingTools: true,
    });
  });
});
