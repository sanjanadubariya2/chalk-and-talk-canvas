/**
 * Voice: one speech session at a time (commands, dictation or captions), the command bar, and the captions bar.
 * The command bar also takes typed commands, so everything voice can do works without a microphone.
 */
import { Captions, Mic, MicOff, Send, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, cx, IconButton } from '../ui';
import { COMMAND_EXAMPLES } from './commands';
import { listen, SPEECH_ERRORS, speechSupported, type SpeechSession } from './speech';

export type SpeechMode = 'command' | 'handsfree' | 'dictation' | 'captions';
export interface SpeechState { mode: SpeechMode | null; interim: string; error: string }

/** A single recogniser shared by the board. Starting a mode stops the previous one. */
export function useSpeech(lang: string) {
  const [st, setSt] = useState<SpeechState>({ mode: null, interim: '', error: '' });
  const session = useRef<SpeechSession | null>(null);
  const gen = useRef(0);
  const stop = useCallback(() => { gen.current++; session.current?.stop(); session.current = null; setSt((s) => ({ ...s, mode: null, interim: '' })); }, []);
  const start = useCallback((mode: SpeechMode, onFinal: (text: string) => void, langOverride?: string) => {
    session.current?.stop(); const my = ++gen.current;
    setSt({ mode, interim: '', error: '' });
    session.current = listen({
      lang: langOverride ?? lang, continuous: mode !== 'command',
      onText: (text, final) => { if (gen.current !== my) return; if (final) { setSt((s) => ({ ...s, interim: '' })); onFinal(text); } else setSt((s) => ({ ...s, interim: text })); },
      onError: (code) => { if (gen.current !== my) return; setSt((s) => ({ ...s, error: SPEECH_ERRORS[code] ?? `Speech recognition stopped (${code}).` })); },
      onEnd: () => { if (gen.current !== my) return; session.current = null; setSt((s) => ({ ...s, mode: null, interim: '' })); },
    });
  }, [lang]);
  useEffect(() => () => session.current?.stop(), []);
  return { ...st, start, stop, supported: speechSupported() };
}

export interface LogEntry { heard: string; reply: string; ok: boolean; voice: boolean }

export function VoicePanel({ speech, log, onCommand, onClose, onListen, langNote }: {
  speech: ReturnType<typeof useSpeech>; log: LogEntry[]; onCommand: (text: string) => void; onClose: () => void;
  onListen: (mode: 'command' | 'handsfree') => void; langNote: string | null;
}) {
  const [text, setText] = useState('');
  const listening = speech.mode === 'command' || speech.mode === 'handsfree';
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  return (
    <section aria-label="Command bar" className="tray pointer-events-auto w-[min(560px,calc(100vw-24px))] flex flex-col overflow-hidden fade-in">
      <form className="flex items-center gap-1.5 p-1.5 border-b border-line" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onCommand(text.trim()); setText(''); } }}>
        <button type="button" onClick={() => (speech.mode === 'command' ? speech.stop() : onListen('command'))} aria-pressed={speech.mode === 'command'}
          aria-label={speech.mode === 'command' ? 'Stop listening' : 'Speak a command'}
          className={cx('icon-btn !w-11 !h-11 rounded-full flex-none', speech.mode === 'command' ? 'bg-danger text-primary-on animate-pulse' : 'bg-primary-soft text-primary')}>
          {speech.mode === 'command' ? <MicOff /> : <Mic />}
        </button>
        <input ref={inputRef} id="command-input" className="input flex-1 !border-0 !shadow-none text-base" placeholder={listening ? 'Listening…' : 'Type or say a command, for example “set a timer for 5 minutes”'}
          value={listening && speech.interim ? speech.interim : text} onChange={(e) => setText(e.target.value)} aria-label="Command" autoComplete="off" />
        <IconButton label="Run command" type="submit" disabled={!text.trim()}><Send /></IconButton>
        <IconButton label="Close command bar" onClick={onClose}><X /></IconButton>
      </form>
      <div className="p-3 grid gap-3 max-h-[min(50dvh,420px)] overflow-auto scroll-thin">
        {speech.error && <p className="text-xs rounded-md bg-warning-soft text-warning px-3 py-2" role="alert">{speech.error}</p>}
        {!speech.supported && <p className="text-xs text-ink-3">This browser cannot turn speech into text, so type commands instead. Voice works in current Chrome and Edge.</p>}
        {langNote && <p className="text-xs text-ink-3">{langNote}</p>}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="w-4 h-4 accent-[var(--c-primary)]" checked={speech.mode === 'handsfree'} disabled={!speech.supported}
            onChange={(e) => (e.target.checked ? onListen('handsfree') : speech.stop())} />
          Hands-free: keep listening for commands that start with “Board”
          {speech.mode === 'handsfree' && <span className="badge badge-danger ml-auto"><Mic />Listening</span>}
        </label>
        {log.length > 0 && (
          <ol className="grid gap-1.5" aria-label="Recent commands" aria-live="polite">
            {log.slice(-5).reverse().map((l, i) => (
              <li key={i} className="text-sm grid gap-0.5 rounded-md bg-surface-2 px-3 py-2">
                <span className="text-ink-3 text-xs">{l.voice ? 'Heard' : 'Typed'}: “{l.heard}”</span>
                <span className={cx('font-semibold', !l.ok && 'text-warning')}>{l.reply}</span>
              </li>
            ))}
          </ol>
        )}
        <div className="grid gap-1.5">
          <span className="eyebrow">Try</span>
          <div className="flex flex-wrap gap-1.5">{COMMAND_EXAMPLES.slice(0, 12).map((c) => <button key={c} type="button" className="badge hover:bg-surface-3 cursor-pointer !text-xs" onClick={() => onCommand(c)}>{c}</button>)}</div>
        </div>
        <p className="text-xs text-ink-3">Commands are matched on this device from a fixed set of phrases and use the same actions as the buttons, so anything they change can be undone. Speech is turned into text by the browser’s speech service. A screen recording still needs one tap when the browser asks what to share.</p>
      </div>
    </section>
  );
}

export function CaptionsBar({ lines, interim, onStop, error }: { lines: string[]; interim: string; onStop: () => void; error: string }) {
  return (
    <div className="pointer-events-auto rounded-lg px-5 py-3 max-w-[min(960px,calc(100vw-24px))] w-full shadow-lg" style={{ background: 'rgba(15,23,42,0.88)', color: '#fff' }} role="region" aria-label="Live captions">
      <div className="flex items-start gap-3">
        <Captions className="w-5 h-5 flex-none mt-1 opacity-70" aria-hidden="true" />
        <p className="flex-1 text-xl leading-snug font-medium" aria-live="polite">
          {error ? <span className="text-base">{error}</span> : (<>{lines.slice(-2).join(' ')} <span className="opacity-60">{interim}</span>{!lines.length && !interim && <span className="opacity-60 text-base">Captions are on. Start speaking…</span>}</>)}
        </p>
        <Button size="sm" variant="secondary" onClick={onStop}>Stop captions</Button>
      </div>
    </div>
  );
}
