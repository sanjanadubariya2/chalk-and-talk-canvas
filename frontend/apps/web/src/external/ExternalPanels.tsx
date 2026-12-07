import { Button, Field, Icons, Input, Select, TextArea } from '@cat/ui';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import {
  TRANSLATE_LANGUAGES,
  TRANSLATE_MAX_CHARS,
  googleSearchUrl,
  googleTranslateUrl,
  openInNewTab,
  parseMeetingLink,
  parseYouTube,
  youTubeEmbedUrl,
  youTubeWatchUrl,
  type SearchKind,
  type TranslateLanguage,
  type YouTubeVideo,
} from './links';
import { useOnline } from './use-online';

/**
 * Tool-window content for the external services (A1-T10, ADR-021). Category 2 services say
 * "opens in a new tab" on the control that opens them; the YouTube embed always offers
 * "Open on YouTube". Offline, each window says what needs the internet instead of failing.
 */
export interface ExternalPanelProps {
  /** Text the window opens with, for example a link from a typed command. */
  initial?: string;
}

const NEW_TAB = 'opens in a new tab';

function OfflineNotice({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-md border border-warning bg-warning-subtle p-3 text-sm text-text"
    >
      <Icons.WifiOff aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** A real link to an outside page, labelled as opening a new tab. */
function NewTabLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-2 hover:text-primary-hover pointer-coarse:min-h-11"
    >
      {children}
      <span className="text-text-muted">({NEW_TAB})</span>
      <Icons.ExternalLink aria-hidden className="size-3.5" />
    </a>
  );
}

/* ---------- YouTube (category 1: in-app embed of an external player) ---------- */

export function YouTubePanel({ initial = '' }: ExternalPanelProps) {
  const online = useOnline();
  const [link, setLink] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [video, setVideo] = useState<YouTubeVideo | null>(() => {
    const parsed = parseYouTube(initial);
    return initial && parsed.ok ? parsed.value : null;
  });

  function play(e: FormEvent) {
    e.preventDefault();
    const parsed = parseYouTube(link);
    if (parsed.ok) {
      setVideo(parsed.value);
      setError(null);
    } else {
      setError(parsed.message);
    }
  }

  return (
    <div className="grid gap-3">
      <form className="flex items-end gap-2" onSubmit={play} noValidate>
        <Field label="YouTube link" error={error} className="min-w-0 flex-1">
          {(p) => (
            <Input
              {...p}
              type="url"
              inputMode="url"
              placeholder="https://www.youtube.com/watch?v=…"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" icon={<Icons.Play />}>
          Play
        </Button>
      </form>
      {video &&
        (online ? (
          <iframe
            key={video.id + String(video.start ?? '')}
            title="YouTube video player"
            src={youTubeEmbedUrl(video)}
            className="aspect-video w-full rounded-md border border-border bg-black"
            allow="encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
            allowFullScreen
          />
        ) : (
          <OfflineNotice>
            You’re offline. The video plays here again when the connection is back.
          </OfflineNotice>
        ))}
      {video && (
        <p className="text-sm text-text-muted">
          If the video doesn’t play here, the school network may block it.{' '}
          <NewTabLink href={youTubeWatchUrl(video)}>Open on YouTube</NewTabLink>
        </p>
      )}
    </div>
  );
}

/* ---------- Google search (category 2) ---------- */

export function SearchPanel({ initial = '' }: ExternalPanelProps) {
  const online = useOnline();
  const [query, setQuery] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function search(kind: SearchKind) {
    if (!query.trim()) {
      setError('Type what to search for.');
      return;
    }
    setError(null);
    openInNewTab(googleSearchUrl(query, kind));
  }

  return (
    <form
      className="grid gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        search('web');
      }}
    >
      <Field label="Search for" error={error} hint={`Google ${NEW_TAB}; nothing is searched here.`}>
        {(p) => (
          <Input
            {...p}
            type="search"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
      </Field>
      {!online && <OfflineNotice>You’re offline. Searching needs the internet.</OfflineNotice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" icon={<Icons.Search />} disabled={!online}>
          Search Google ({NEW_TAB})
        </Button>
        <Button
          type="button"
          icon={<Icons.Image />}
          disabled={!online}
          onClick={() => search('images')}
        >
          Search images ({NEW_TAB})
        </Button>
      </div>
    </form>
  );
}

/* ---------- Google Translate (category 2) ---------- */

const LANGUAGE_OPTIONS = TRANSLATE_LANGUAGES.map((l) => ({ value: l.code, label: l.label }));

export function TranslatePanel({ initial = '' }: ExternalPanelProps) {
  const online = useOnline();
  const [text, setText] = useState(initial);
  const [to, setTo] = useState<TranslateLanguage>('hi');
  const [error, setError] = useState<string | null>(null);
  const countId = useId();

  function translate(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) {
      setError('Type the words to translate.');
      return;
    }
    setError(null);
    openInNewTab(googleTranslateUrl(text, to));
  }

  return (
    <form className="grid gap-3" noValidate onSubmit={translate}>
      <Field
        label="Words to translate"
        error={error}
        hint={`Google Translate ${NEW_TAB}; the text is sent to Google.`}
      >
        {(p) => (
          <TextArea
            {...p}
            aria-describedby={[p['aria-describedby'], countId].filter(Boolean).join(' ')}
            rows={3}
            maxLength={TRANSLATE_MAX_CHARS}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
      <p id={countId} className="-mt-2 text-xs text-text-subtle">
        {text.length} of {TRANSLATE_MAX_CHARS.toLocaleString()} characters
      </p>
      <Field label="Into">
        {(p) => (
          <Select
            {...p}
            value={to}
            onValueChange={(v) => setTo(v as TranslateLanguage)}
            options={LANGUAGE_OPTIONS}
          />
        )}
      </Field>
      {!online && <OfflineNotice>You’re offline. Translating needs the internet.</OfflineNotice>}
      <div>
        <Button type="submit" variant="primary" icon={<Icons.Languages />} disabled={!online}>
          Translate ({NEW_TAB})
        </Button>
      </div>
    </form>
  );
}

/* ---------- Join a meeting (category 2) ---------- */

export function MeetingPanel({ initial = '' }: ExternalPanelProps) {
  const online = useOnline();
  const [link, setLink] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function join(e: FormEvent) {
    e.preventDefault();
    const parsed = parseMeetingLink(link);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    setError(null);
    openInNewTab(parsed.value.url);
  }

  return (
    <form className="grid gap-3" noValidate onSubmit={join}>
      <Field
        label="Meeting link"
        error={error}
        hint="Zoom, Google Meet, Microsoft Teams or Webex. The meeting runs in its own tab; share this board window from there."
      >
        {(p) => (
          <Input
            {...p}
            type="url"
            inputMode="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
        )}
      </Field>
      {!online && <OfflineNotice>You’re offline. Meetings need the internet.</OfflineNotice>}
      <div>
        <Button type="submit" variant="primary" icon={<Icons.Video />} disabled={!online}>
          Join meeting ({NEW_TAB})
        </Button>
      </div>
    </form>
  );
}
