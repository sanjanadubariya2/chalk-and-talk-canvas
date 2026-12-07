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
import { useAppT } from '../i18n/use-app-t';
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
  const t = useAppT();
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-2 hover:text-primary-hover pointer-coarse:min-h-11"
    >
      {children}
      <span className="text-text-muted">{t('external.newTab')}</span>
      <Icons.ExternalLink aria-hidden className="size-3.5" />
    </a>
  );
}

/* ---------- YouTube (category 1: in-app embed of an external player) ---------- */

export function YouTubePanel({ initial = '' }: ExternalPanelProps) {
  const t = useAppT();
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
        <Field label={t('external.youtube.link')} error={error} className="min-w-0 flex-1">
          {(p) => (
            <Input
              {...p}
              type="url"
              inputMode="url"
              placeholder={t('external.youtube.placeholder')}
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" icon={<Icons.Play />}>
          {t('external.youtube.play')}
        </Button>
      </form>
      {video &&
        (online ? (
          <iframe
            key={video.id + String(video.start ?? '')}
            title={t('external.youtube.player')}
            src={youTubeEmbedUrl(video)}
            className="aspect-video w-full rounded-md border border-border bg-black"
            allow="encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
            allowFullScreen
          />
        ) : (
          <OfflineNotice>{t('external.youtube.offline')}</OfflineNotice>
        ))}
      {video && (
        <p className="text-sm text-text-muted">
          {t('external.youtube.blocked')}{' '}
          <NewTabLink href={youTubeWatchUrl(video)}>{t('external.youtube.open')}</NewTabLink>
        </p>
      )}
    </div>
  );
}

/* ---------- Google search (category 2) ---------- */

export function SearchPanel({ initial = '' }: ExternalPanelProps) {
  const t = useAppT();
  const online = useOnline();
  const [query, setQuery] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function search(kind: SearchKind) {
    if (!query.trim()) {
      setError(t('external.search.empty'));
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
      <Field label={t('external.search.label')} error={error} hint={t('external.search.hint')}>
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
      {!online && <OfflineNotice>{t('external.search.offline')}</OfflineNotice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" icon={<Icons.Search />} disabled={!online}>
          {t('external.search.web')}
        </Button>
        <Button
          type="button"
          icon={<Icons.Image />}
          disabled={!online}
          onClick={() => search('images')}
        >
          {t('external.search.images')}
        </Button>
      </div>
    </form>
  );
}

/* ---------- Google Translate (category 2) ---------- */

const LANGUAGE_OPTIONS = TRANSLATE_LANGUAGES.map((l) => ({ value: l.code, label: l.label }));

export function TranslatePanel({ initial = '' }: ExternalPanelProps) {
  const t = useAppT();
  const online = useOnline();
  const [text, setText] = useState(initial);
  const [to, setTo] = useState<TranslateLanguage>('hi');
  const [error, setError] = useState<string | null>(null);
  const countId = useId();

  function translate(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) {
      setError(t('external.translate.empty'));
      return;
    }
    setError(null);
    openInNewTab(googleTranslateUrl(text, to));
  }

  return (
    <form className="grid gap-3" noValidate onSubmit={translate}>
      <Field
        label={t('external.translate.label')}
        error={error}
        hint={t('external.translate.hint')}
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
        {t('external.translate.count', { count: text.length, max: TRANSLATE_MAX_CHARS })}
      </p>
      <Field label={t('external.translate.into')}>
        {(p) => (
          <Select
            {...p}
            value={to}
            onValueChange={(v) => setTo(v as TranslateLanguage)}
            options={LANGUAGE_OPTIONS}
          />
        )}
      </Field>
      {!online && <OfflineNotice>{t('external.translate.offline')}</OfflineNotice>}
      <div>
        <Button type="submit" variant="primary" icon={<Icons.Languages />} disabled={!online}>
          {t('external.translate.submit')}
        </Button>
      </div>
    </form>
  );
}

/* ---------- Join a meeting (category 2) ---------- */

export function MeetingPanel({ initial = '' }: ExternalPanelProps) {
  const t = useAppT();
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
      <Field label={t('external.meeting.label')} error={error} hint={t('external.meeting.hint')}>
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
      {!online && <OfflineNotice>{t('external.meeting.offline')}</OfflineNotice>}
      <div>
        <Button type="submit" variant="primary" icon={<Icons.Video />} disabled={!online}>
          {t('external.meeting.submit')}
        </Button>
      </div>
    </form>
  );
}
