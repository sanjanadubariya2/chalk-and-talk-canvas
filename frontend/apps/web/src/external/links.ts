/**
 * External services (A1-T10, ADR-021, master-product-definition §4.6). Pure helpers that turn what a
 * teacher typed into the address of an outside service. Category 2 services (search, translate,
 * meetings, web links) open in a new tab; the YouTube player (category 1) is an embed with
 * "Open on YouTube" always offered. Nothing here claims an in-app integration that does not exist.
 */

/** A parse result: the value, or a message that says what to type instead. */
export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

/* ---------- Web addresses ---------- */

/**
 * An http(s) address from what was typed. A bare host ("example.org/page") gets https://. Other
 * schemes (javascript:, data:, file:) are refused.
 */
export function parseWebAddress(input: string): Parsed<URL> {
  const text = input.trim();
  if (!text) return { ok: false, message: 'Type or paste a web address.' };
  if (/\s/.test(text)) return { ok: false, message: 'A web address has no spaces.' };
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(text);
  let url: URL;
  try {
    url = new URL(hasScheme ? text : `https://${text}`);
  } catch {
    return { ok: false, message: 'That doesn’t look like a web address.' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, message: 'Only web addresses (https://…) can be opened.' };
  }
  if (!url.hostname.includes('.') && url.hostname !== 'localhost') {
    return { ok: false, message: 'That doesn’t look like a web address.' };
  }
  if (url.username || url.password) {
    return { ok: false, message: 'Web addresses with a user name or password can’t be opened.' };
  }
  return { ok: true, value: url };
}

/* ---------- Google search ---------- */

export type SearchKind = 'web' | 'images';

export function googleSearchUrl(query: string, kind: SearchKind = 'web'): string {
  const url = new URL('https://www.google.com/search');
  url.searchParams.set('q', query.trim());
  if (kind === 'images') url.searchParams.set('tbm', 'isch');
  return url.toString();
}

/* ---------- Google Translate ---------- */

/** Target languages offered in the Translate window, by BCP 47 code. */
export const TRANSLATE_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ta', label: 'Tamil' },
  { code: 'te', label: 'Telugu' },
  { code: 'kn', label: 'Kannada' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'ar', label: 'Arabic' },
  { code: 'zh-CN', label: 'Chinese (Simplified)' },
] as const;
export type TranslateLanguage = (typeof TRANSLATE_LANGUAGES)[number]['code'];

/** The language whose name (or code) was typed, for commands such as "translate cat into Hindi". */
export function findTranslateLanguage(name: string): TranslateLanguage | null {
  const wanted = name.trim().toLowerCase();
  const hit = TRANSLATE_LANGUAGES.find(
    (l) => l.label.toLowerCase() === wanted || l.code.toLowerCase() === wanted,
  );
  return hit?.code ?? null;
}

/** Google Translate with the text filled in; the source language is detected there. */
export function googleTranslateUrl(text: string, to: TranslateLanguage): string {
  const url = new URL('https://translate.google.com/');
  url.searchParams.set('sl', 'auto');
  url.searchParams.set('tl', to);
  url.searchParams.set('text', text.trim());
  url.searchParams.set('op', 'translate');
  return url.toString();
}

/** Google Translate takes at most 5,000 characters in the address. */
export const TRANSLATE_MAX_CHARS = 5000;

/* ---------- YouTube ---------- */

export interface YouTubeVideo {
  id: string;
  /** Start time in whole seconds, when the link has one. */
  start?: number;
}

const VIDEO_ID = /^[\w-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/** "90", "1m30s", "1h2m3s" → seconds. */
function parseStart(value: string | null): number | undefined {
  if (!value) return undefined;
  if (/^\d+$/.test(value)) return Number(value) || undefined;
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (!m || value === '') return undefined;
  const seconds = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return seconds || undefined;
}

/** A YouTube video from a watch, short, embed, live or youtu.be link, or a bare 11-character id. */
export function parseYouTube(input: string): Parsed<YouTubeVideo> {
  const text = input.trim();
  const invalid = {
    ok: false as const,
    message: 'Paste a YouTube video link, such as https://www.youtube.com/watch?v=…',
  };
  if (!text) return { ok: false, message: 'Paste a YouTube video link.' };
  if (VIDEO_ID.test(text)) return { ok: true, value: { id: text } };
  const address = parseWebAddress(text);
  if (!address.ok) return invalid;
  const url = address.value;
  const host = url.hostname.toLowerCase();
  let id: string | undefined;
  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1];
  } else if (YOUTUBE_HOSTS.has(host)) {
    const [first, second] = url.pathname.split('/').slice(1);
    if (first === 'watch') id = url.searchParams.get('v') ?? undefined;
    else if (first === 'embed' || first === 'shorts' || first === 'live' || first === 'v')
      id = second;
  }
  if (!id || !VIDEO_ID.test(id)) return invalid;
  const start = parseStart(url.searchParams.get('t') ?? url.searchParams.get('start'));
  return { ok: true, value: start ? { id, start } : { id } };
}

/** The privacy-enhanced embed (youtube-nocookie.com), as ADR-021 requires. */
export function youTubeEmbedUrl(video: YouTubeVideo): string {
  const url = new URL(`https://www.youtube-nocookie.com/embed/${video.id}`);
  url.searchParams.set('rel', '0');
  if (video.start) url.searchParams.set('start', String(video.start));
  return url.toString();
}

/** The same video on youtube.com, always offered beside the embed. */
export function youTubeWatchUrl(video: YouTubeVideo): string {
  const url = new URL('https://www.youtube.com/watch');
  url.searchParams.set('v', video.id);
  if (video.start) url.searchParams.set('t', `${video.start}s`);
  return url.toString();
}

/* ---------- Meetings ---------- */

export type MeetingProvider = 'Zoom' | 'Google Meet' | 'Microsoft Teams' | 'Webex';

export interface MeetingLink {
  provider: MeetingProvider;
  url: string;
}

function meetingProvider(host: string): MeetingProvider | null {
  const is = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (is('zoom.us') || is('zoom.com')) return 'Zoom';
  if (host === 'meet.google.com') return 'Google Meet';
  if (host === 'teams.microsoft.com' || host === 'teams.live.com') return 'Microsoft Teams';
  if (is('webex.com')) return 'Webex';
  return null;
}

/** A Zoom, Google Meet, Teams or Webex https link. Other sites are refused, not guessed. */
export function parseMeetingLink(input: string): Parsed<MeetingLink> {
  const address = parseWebAddress(input);
  if (!address.ok) return { ok: false, message: 'Paste the meeting link from your invitation.' };
  const url = address.value;
  const provider = meetingProvider(url.hostname.toLowerCase());
  if (!provider) {
    return {
      ok: false,
      message: 'Paste a Zoom, Google Meet, Microsoft Teams or Webex meeting link.',
    };
  }
  if (url.protocol !== 'https:') {
    return { ok: false, message: 'Meeting links start with https://.' };
  }
  return { ok: true, value: { provider, url: url.toString() } };
}

/* ---------- Opening a new tab ---------- */

/**
 * Opens `url` in a new tab without giving it access to this page (noopener, noreferrer). Call it
 * from a click or key handler so the browser allows it.
 */
export function openInNewTab(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer');
}
