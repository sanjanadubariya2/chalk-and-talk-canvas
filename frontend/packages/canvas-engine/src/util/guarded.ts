/** Runs plugin geometry; a throwing plugin falls back to the default (and never breaks hit-testing). */
export function guarded<T>(fn: () => T): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}
