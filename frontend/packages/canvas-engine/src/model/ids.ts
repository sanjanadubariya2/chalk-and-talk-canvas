import { must } from '../util/must';
/**
 * UUID v7 (RFC 9562) generator. Schema §3 prefers v7 client-generated IDs: time-ordered,
 * which keeps database and diff output roughly chronological.
 *
 * The random source and clock are injectable so tests are deterministic. The default random
 * source is the platform's `crypto.getRandomValues` (browsers and Node ≥ 19). There is no
 * insecure `Math.random` fallback: if no CSPRNG exists, creating the generator throws.
 */
export type RandomFill = (bytes: Uint8Array) => Uint8Array;
export type IdGenerator = () => string;

export function createUuidV7Generator(
  options: { random?: RandomFill; now?: () => number } = {},
): IdGenerator {
  const random = options.random ?? defaultRandom();
  const now = options.now ?? (() => Date.now());
  let lastMs = -1;
  let seq = 0;
  return () => {
    let ms = now();
    const bytes = random(new Uint8Array(16));
    // Monotonic within one millisecond: use a 12-bit counter in rand_a (RFC 9562 §6.2, method 1).
    if (ms <= lastMs) {
      ms = lastMs;
      seq = (seq + 1) & 0xfff;
      if (seq === 0) ms = ++lastMs;
    } else {
      seq = ((must(bytes[6]) & 0x0f) << 8) | must(bytes[7]);
      seq &= 0x7ff; // leave headroom for increments
    }
    lastMs = ms;
    // 48-bit big-endian timestamp.
    let t = ms;
    for (let i = 5; i >= 0; i--) {
      bytes[i] = t % 256;
      t = Math.floor(t / 256);
    }
    bytes[6] = 0x70 | ((seq >> 8) & 0x0f);
    bytes[7] = seq & 0xff;
    bytes[8] = 0x80 | (must(bytes[8]) & 0x3f);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };
}

function defaultRandom(): RandomFill {
  const c = (globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => Uint8Array } }).crypto;
  const fill = c?.getRandomValues?.bind(c);
  if (!fill) {
    throw new Error('No crypto.getRandomValues available; pass options.random');
  }
  return (b) => fill(b);
}

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
