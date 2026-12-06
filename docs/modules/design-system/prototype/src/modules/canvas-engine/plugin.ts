/**
 * What a tool window may do to the board. Mirrors the production rule that plugins change the document only
 * through EngineCommands (module-boundaries §3.1): every call below is one undoable step.
 */
import type { El, Surface } from './model';

export interface BoardApi {
  /** Elements in local coordinates (0,0 = their top-left); the board centres them in view and selects them. */
  place: (els: El[], label: string) => void;
  /** An image (data: or blob: URL) placed in view, w × h world units. */
  placeImage: (href: string, w: number, h: number, alt: string) => void;
  /** New pages after the current one (slides, PDF pages); the board moves to the first of them. */
  addPages: (pages: { title: string; elements: El[] }[], label: string) => void;
  /** Current ink as a concrete hex for the page surface, so placed content matches the teacher's pen. */
  ink: string;
  surface: Surface;
  /** Selected typed text, if exactly one text box is selected (used by Translate). */
  selectedText: string | null;
  online: boolean;
}
