/**
 * Print a board, or save it as PDF through the browser's print dialog ("Save as PDF"). Every page is drawn by
 * the board's own renderer on its own sheet, with the board and page titles, so it can go home to parents.
 */
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { Board } from '../canvas-engine/model';
import { PageThumb } from '../canvas-engine/render';

export function printBoard(board: Board, only?: number): boolean {
  const host = document.createElement('div');
  host.id = 'print-root';
  const style = document.createElement('style');
  style.textContent = `
    #print-root { display: none; }
    @media print {
      @page { size: A4 landscape; margin: 12mm; }
      body > *:not(#print-root) { display: none !important; }
      #print-root { display: block; }
      .print-sheet { break-after: page; page-break-after: always; display: flex; flex-direction: column; height: 180mm; }
      .print-sheet:last-child { break-after: auto; page-break-after: auto; }
      .print-sheet header { font: 600 12pt var(--font-ui); color: #111; margin-bottom: 4mm; display: flex; justify-content: space-between; }
      .print-sheet svg { flex: 1; width: 100%; height: 100%; border: 0.3mm solid #ccc; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    }`;
  document.head.appendChild(style); document.body.appendChild(host);
  const pages = only === undefined ? board.pages.map((p, i) => [p, i] as const) : [[board.pages[only]!, only] as const];
  const root = createRoot(host);
  flushSync(() => root.render(
    <>{pages.map(([pg, i]) => (
      <section key={pg.id} className="print-sheet">
        <header><span>{board.title}: {pg.title || `Page ${i + 1}`}</span><span>{i + 1} / {board.pages.length}</span></header>
        <PageThumb page={pg} idPrefix={`print-${pg.id}`} />
      </section>
    ))}</>,
  ));
  const cleanup = () => { root.unmount(); host.remove(); style.remove(); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  try { window.print(); } catch { cleanup(); return false; }
  // Some browsers (and sandboxed previews) never fire afterprint.
  window.setTimeout(() => { if (document.body.contains(host)) cleanup(); }, 60_000);
  return true;
}
