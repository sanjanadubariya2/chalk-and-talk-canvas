/** Expiry choices for a new link. The contract allows up to 365 days ahead (sharing.md §3). */
export const EXPIRY_CHOICES = [
  { value: 'never', label: 'Never expires', days: null },
  { value: '1', label: 'Expires in 1 day', days: 1 },
  { value: '7', label: 'Expires in 7 days', days: 7 },
  { value: '30', label: 'Expires in 30 days', days: 30 },
  { value: '90', label: 'Expires in 90 days', days: 90 },
] as const;

export type ExpiryChoice = (typeof EXPIRY_CHOICES)[number]['value'];

/** The `expiresAt` to send for a choice, counted from `now`; null means no expiry. */
export function expiresAtFor(choice: ExpiryChoice, now: number = Date.now()): string | null {
  const days = EXPIRY_CHOICES.find((c) => c.value === choice)?.days ?? null;
  return days === null ? null : new Date(now + days * 86_400_000).toISOString();
}
