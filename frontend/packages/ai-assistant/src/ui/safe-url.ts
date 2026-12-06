/** Returns the URL only if it is an absolute `http:` or `https:` URL (contract §7.6). */
export function safeHttpUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}
