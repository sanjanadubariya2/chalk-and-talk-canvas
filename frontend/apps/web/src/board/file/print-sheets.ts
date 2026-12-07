/** Class names the print stylesheet in index.css uses. */
export const PRINT_ROOT_CLASS = 'cat-print-root';
export const PRINT_SHEET_CLASS = 'cat-print-sheet';

/** Removed after this long even if the browser never says printing ended. */
const CLEANUP_FALLBACK_MS = 10 * 60_000;

/**
 * Prints one picture per sheet (A1-T14 "Print or save as PDF"). The pictures go into a container
 * that only the print stylesheet shows, the browser's print dialog opens (where "Save as PDF" is
 * offered), and the container and its object URLs are removed when printing ends.
 */
export async function printSheets(
  pictures: readonly Blob[],
  env: { doc?: Document; win?: Window } = {},
): Promise<void> {
  const doc = env.doc ?? document;
  const win = env.win ?? window;
  doc.querySelector(`.${PRINT_ROOT_CLASS}`)?.remove();
  const root = doc.createElement('div');
  root.className = PRINT_ROOT_CLASS;
  root.setAttribute('aria-hidden', 'true');
  const urls = pictures.map((p) => URL.createObjectURL(p));
  const images = urls.map((url) => {
    const sheet = doc.createElement('div');
    sheet.className = PRINT_SHEET_CLASS;
    const img = doc.createElement('img');
    img.alt = '';
    img.src = url;
    sheet.append(img);
    root.append(sheet);
    return img;
  });
  doc.body.append(root);
  await Promise.all(images.map((img) => img.decode().catch(() => undefined)));

  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    win.removeEventListener('afterprint', cleanup);
    win.clearTimeout(timer);
    root.remove();
    for (const url of urls) URL.revokeObjectURL(url);
  };
  win.addEventListener('afterprint', cleanup);
  const timer = win.setTimeout(cleanup, CLEANUP_FALLBACK_MS);
  win.print();
}
