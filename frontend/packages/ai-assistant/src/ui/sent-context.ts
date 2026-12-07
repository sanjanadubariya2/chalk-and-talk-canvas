/**
 * What the server sends to the AI service for one message, in the words the panel shows.
 * It mirrors contract §8.2 (sources and caps), §8.4 (per-intent context), §8.5 (history) and
 * §8.6 (never sent). The request carries only IDs; the server extracts the content, so the panel
 * describes the extraction rules rather than copying board content (contract §8.1).
 *
 * Keep this in step with the contract: a change to §8 changes this file and its tests.
 */
import { LIMITS, type AiIntent } from '../protocol/schemas';

export interface SentContextInput {
  readonly intent: AiIntent;
  readonly boardTitle: string;
  readonly pageLabel: string;
  readonly selectedCount: number;
  /** The selection chip is on and something is selected. */
  readonly selectionSent: boolean;
  /** The lesson chip is on and the board has a lesson. */
  readonly lessonTitle: string | null;
  /** A conversation is open, so earlier messages exist. */
  readonly hasEarlierMessages: boolean;
}

export interface SentItem {
  readonly id:
    'message' | 'board' | 'selection' | 'page' | 'other-pages' | 'all-pages' | 'lesson' | 'history';
  readonly label: string;
  readonly detail: string;
}

/** Contract §8.2 caps, in characters of extracted text. */
export const CONTEXT_CAPS = {
  message: LIMITS.messageMaxChars,
  boardHeader: 500,
  selection: 8_000,
  restOfPage: 6_000,
  otherPageTitles: 2_000,
  lesson: 6_000,
  history: 16_000,
  lessonNotesAllPages: 24_000,
} as const;

/** Contract §8.4: intents that do not send earlier messages. */
const NO_HISTORY: ReadonlySet<AiIntent> = new Set<AiIntent>(['LESSON_NOTES', 'SUMMARIZE']);

/** Contract §8.6, always. */
export const NEVER_SENT: readonly string[] = [
  'Your name, email address or account details, or anyone else’s',
  'Your other boards and other conversations',
  'File names, image pixels and the text inside imported PDFs',
  'Internal item IDs, cookies and your network address',
];

const UNREADABLE = 'Handwriting, images and PDF pages are only counted, never read.';

const chars = (n: number) => `${n.toLocaleString('en-GB')} characters`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The items sent with one message, in the order the server assembles them. */
export function describeSentContext(input: SentContextInput): SentItem[] {
  const items: SentItem[] = [
    {
      id: 'message',
      label: 'Your message',
      detail: `What you type, or the quick action’s wording if you leave it empty (up to ${chars(CONTEXT_CAPS.message)}).`,
    },
    {
      id: 'board',
      label: `Board “${input.boardTitle}”, ${input.pageLabel}`,
      detail: 'The board title, the page title and position, and the page background colour.',
    },
  ];

  if (input.intent === 'LESSON_NOTES') {
    items.push({
      id: 'all-pages',
      label: 'The text of every page',
      detail: `Text and shape labels from all pages, in page order (up to ${chars(CONTEXT_CAPS.lessonNotesAllPages)} in total). ${UNREADABLE}`,
    });
  } else {
    if (input.selectionSent) {
      items.push({
        id: 'selection',
        label: plural(input.selectedCount, 'selected item'),
        detail: `Their text and shape labels, in reading order (up to ${chars(CONTEXT_CAPS.selection)}).`,
      });
    }
    const leftOut = input.selectedCount > 0 && !input.selectionSent;
    items.push({
      id: 'page',
      label: input.selectionSent ? 'The rest of this page' : 'Everything on this page',
      detail:
        `Text and shape labels of ${input.selectionSent ? 'the other items' : 'the items'} on this page (up to ${chars(CONTEXT_CAPS.restOfPage)}). ` +
        (leftOut
          ? 'Leaving out the selection only stops the Copilot focusing on it: the selected items are still on this page, so their text is still sent. '
          : '') +
        UNREADABLE,
    });
    items.push({
      id: 'other-pages',
      label: 'Other page titles',
      detail: `Only the titles of the board’s other pages (up to ${chars(CONTEXT_CAPS.otherPageTitles)}).`,
    });
  }

  if (input.lessonTitle !== null) {
    items.push({
      id: 'lesson',
      label: `Lesson “${input.lessonTitle}”`,
      detail: `Course, subject, grade level, unit and lesson titles, duration, objectives, notes and the names of resources (up to ${chars(CONTEXT_CAPS.lesson)}).`,
    });
  }

  if (input.hasEarlierMessages && !NO_HISTORY.has(input.intent)) {
    items.push({
      id: 'history',
      label: 'Earlier messages in this conversation',
      detail: `The most recent messages, newest kept first (up to ${chars(CONTEXT_CAPS.history)}). Earlier suggestions are sent as their one-line summary.`,
    });
  }
  return items;
}
