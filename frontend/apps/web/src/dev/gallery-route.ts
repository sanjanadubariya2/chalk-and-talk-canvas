/**
 * The component gallery (/dev/ui) exists in development builds only (A1-T2). Whether it is built at
 * all is decided statically in Root.tsx, so production bundles do not contain it.
 * `#dev-ui` is accepted as well as the path, for static hosting without server routes.
 */
export function isGalleryLocation(loc: Pick<Location, 'pathname' | 'hash'>): boolean {
  return loc.pathname.replace(/\/+$/, '') === '/dev/ui' || loc.hash.startsWith('#dev-ui');
}
