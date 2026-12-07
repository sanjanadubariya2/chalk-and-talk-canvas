import type { Messages } from './translator';

/** @cat/ui's own strings (English source). Apps merge these into their catalogues. */
export const UI_MESSAGES_EN = {
  'ui.spinner.loading': 'Loading',
  'ui.dialog.close': 'Close',
  'ui.toast.region': 'Notifications',
  'ui.toast.dismiss': 'Dismiss',
} as const satisfies Messages;
