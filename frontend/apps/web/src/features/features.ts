import type { Capabilities } from '@cat/api-client';
import { FEATURE_FLAGS, type FeatureFlag } from '@cat/contracts';
import { createContext, useContext } from 'react';
import type { FeatureFlags } from '../shell/registry';

/** Flags decided in the browser rather than by server capabilities. */
export type ClientFeatureFlag = Extract<FeatureFlag, 'speech' | 'teachingTools'>;
export type ClientFlags = Readonly<Record<ClientFeatureFlag, boolean>>;

export type FeaturesStatus = 'loading' | 'ready' | 'error';

export interface FeaturesValue {
  flags: FeatureFlags;
  status: FeaturesStatus;
  /** The server capabilities once loaded; undefined while loading or after a failure. */
  capabilities: Capabilities | undefined;
  /** The capabilities failure, shown to the user; null otherwise. */
  error: unknown;
  /** True while a capabilities request is in flight, including a retry after a failure. */
  checking: boolean;
  retry: () => void;
}

export const ALL_OFF: FeatureFlags = Object.fromEntries(
  FEATURE_FLAGS.map((flag) => [flag, false]),
) as Record<FeatureFlag, boolean>;

/**
 * Flags from the build environment. `speech` stays off unless explicitly enabled (ADR-024: pending
 * the AR-T11 assessment). `teachingTools` ships dark until its integration lands.
 */
export function clientFlagsFromEnv(env: Record<string, unknown>): ClientFlags {
  return {
    speech: env['VITE_FEATURE_SPEECH'] === 'true',
    teachingTools: env['VITE_FEATURE_TEACHING_TOOLS'] === 'true',
  };
}

/**
 * Combines server capabilities and client flags. Until capabilities load, and if they fail,
 * every flag is off: nothing is shown that the server has not confirmed.
 */
export function resolveFlags(
  capabilities: Capabilities | undefined,
  client: ClientFlags,
): FeatureFlags {
  if (!capabilities) return ALL_OFF;
  return {
    ai: capabilities.features.ai,
    sharing: capabilities.features.sharing,
    curriculum: capabilities.features.curriculum,
    pdfImport: capabilities.features.pdfImport,
    speech: client.speech,
    teachingTools: client.teachingTools,
  };
}

export const FeaturesContext = createContext<FeaturesValue | null>(null);

export function useFeatures(): FeaturesValue {
  const value = useContext(FeaturesContext);
  if (!value) throw new Error('useFeatures must be used inside <FeaturesProvider>');
  return value;
}

export function useFeature(flag: FeatureFlag): boolean {
  return useFeatures().flags[flag];
}
