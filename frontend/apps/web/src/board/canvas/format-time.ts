/** A local time such as "Mon 7 Dec, 09:41", in the browser's language. */
export function formatSavedAt(epochMs: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(epochMs));
}
