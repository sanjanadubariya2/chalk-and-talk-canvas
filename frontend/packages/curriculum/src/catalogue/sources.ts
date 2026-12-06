/**
 * Catalogue sources: where verified catalogue records are allowed to come from.
 *
 * A verified catalogue entry must name a registered source. A source records
 * the authority that publishes it, the official domains it links to, the
 * licence terms for metadata reuse and redistribution, and the project decision
 * that approved it.
 *
 * `CONFIGURED_SOURCES` is intentionally EMPTY. The product owner and the
 * architect choose the authorised textbook metadata source (implementation
 * backlog, "Open decisions"). Until then the package ships no real records,
 * and the UI must show "No catalogue source configured".
 */
import { z } from 'zod';
import { countryCodeSchema, slugIdSchema } from './jurisdiction';

const hostnameSchema = z
  .string()
  .regex(
    /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
    'must be a lowercase hostname',
  );

export const catalogueSourceSchema = z.object({
  id: slugIdSchema,
  name: z.string().min(1).max(200),
  /** The official body that publishes the records, e.g. a national education council. */
  authority: z.string().min(1).max(200),
  countryCodes: z.array(countryCodeSchema).min(1),
  /** Only links on these domains (or their subdomains) are allowed for this source's entries. */
  officialDomains: z.array(hostnameSchema).min(1),
  licence: z.object({
    name: z.string().min(1).max(200),
    termsUrl: z.url({ protocol: /^https$/ }),
    /** May we store and display bibliographic metadata (titles, chapters)? */
    permitsMetadataUse: z.boolean(),
    /** May we host or redistribute the book files? If false, we may only link out to the official site. */
    permitsRedistribution: z.boolean(),
  }),
  /** Where the decision to use this source is recorded, e.g. "ADR-012" or "CR-004". */
  approval: z.object({
    decisionRef: z.string().min(1).max(60),
    approvedAt: z.iso.date(),
  }),
});
export type CatalogueSource = z.infer<typeof catalogueSourceSchema>;

/**
 * Sources approved for this build. EMPTY until the textbook metadata source
 * decision is recorded. Do not add entries without a decision reference.
 */
export const CONFIGURED_SOURCES: readonly CatalogueSource[] = Object.freeze([]);

/** True when `url` is https and its host is one of `domains` or a subdomain of one. */
export function isUrlOnOfficialDomain(url: string, domains: readonly string[]): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}
