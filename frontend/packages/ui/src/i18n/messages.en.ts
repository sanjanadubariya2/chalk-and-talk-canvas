import type { Messages } from './translator';

/** @cat/ui's own strings (English source). Apps merge these into their catalogues. */
export const UI_MESSAGES_EN = {
  'ui.spinner.loading': 'Loading',
  'ui.dialog.close': 'Close',
  'ui.toast.region': 'Notifications',
  'ui.toast.dismiss': 'Dismiss',
  'ui.ink.legend': 'Ink colour',
  'ui.ink.default': 'Default ink',
  'ui.ink.hint':
    '{surface, select, page {Shades suit this page.} other {Shades suit {surface} pages.}} Ink already on the board keeps its colour.',
} as const satisfies Messages;
