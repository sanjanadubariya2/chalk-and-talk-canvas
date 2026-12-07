/** Characters Windows, macOS or Linux refuse in file names. */
const NOT_IN_FILE_NAMES = new Set(['\\', '/', ':', '*', '?', '"', '<', '>', '|']);

/** A file name from a board title: no path or control characters, at most 100 characters. */
export function fileBaseName(title: string | undefined): string {
  const name = [...(title ?? '')]
    .filter((c) => c.charCodeAt(0) >= 0x20 && c !== '\u007f' && !NOT_IN_FILE_NAMES.has(c))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 100)
    .trim();
  return name || 'board';
}

/** Saves `blob` through the browser's download, as `filename`. */
export function downloadBlob(blob: Blob, filename: string, doc: Document = document): void {
  const url = URL.createObjectURL(blob);
  const link = doc.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.hidden = true;
  doc.body.append(link);
  link.click();
  link.remove();
  // Revoked once the browser has started the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
