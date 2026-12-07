/** How often the picture refreshes: smooth, low-power, or one step a second for reduced motion. */
export function frameInterval(options: { lowPower: boolean; reducedMotion: boolean }): number {
  if (options.reducedMotion) return 1000;
  return options.lowPower ? 250 : 1000 / 30;
}

/** The user's reduced-motion preference, read once. */
export function prefersReducedMotion(): boolean {
  return (
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
