/**
 * Thin wrapper over the browser's Web Speech API (SpeechRecognition). Chrome and Edge send audio to their
 * speech service, so recognition needs the internet; Firefox does not support it. All callers show these limits.
 */
import type { Lang } from '../../i18n';

export const SPEECH_LANG: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', ta: 'ta-IN', es: 'es-ES', te: 'te-IN', kn: 'kn-IN' };

interface RecResult { isFinal: boolean; 0: { transcript: string } }
interface RecEvent { resultIndex: number; results: ArrayLike<RecResult> }
interface Recognizer {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: RecEvent) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
}
type Ctor = new () => Recognizer;
const ctor = (): Ctor | null => {
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
export const speechSupported = () => typeof window !== 'undefined' && !!ctor();

export const SPEECH_ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone access was blocked. Allow the microphone for this site in the browser, then try again.',
  'service-not-allowed': 'This browser’s speech service is not available here (embedded previews often block it). It works in the app in Chrome and Edge.',
  network: 'Speech recognition needs the internet: the browser sends audio to its speech service.',
  'no-speech': 'No speech was heard. Check the microphone and try again.',
  'audio-capture': 'No microphone was found.',
  'language-not-supported': 'This browser cannot recognise speech in the interface language.',
  unsupported: 'This browser cannot turn speech into text. Use a current Chrome or Edge, or type instead.',
};

export interface SpeechSession { stop: () => void }
/**
 * Starts recognition. `continuous` keeps listening (and restarts after the browser's silence timeout) until stop().
 * onText receives interim text (final=false) and finished phrases (final=true).
 */
export function listen(opts: { lang: string; continuous: boolean; onText: (text: string, final: boolean) => void; onError: (code: string) => void; onEnd: () => void }): SpeechSession {
  const C = ctor();
  if (!C) { window.setTimeout(() => { opts.onError('unsupported'); opts.onEnd(); }, 0); return { stop: () => {} }; }
  let wanted = true; let failed = false;
  const rec = new C();
  rec.lang = opts.lang; rec.continuous = opts.continuous; rec.interimResults = true;
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]!; const t = r[0].transcript.trim();
      if (r.isFinal) { if (t) opts.onText(t, true); } else interim += `${t} `;
    }
    if (interim.trim()) opts.onText(interim.trim(), false);
  };
  rec.onerror = (e) => { if (e.error === 'aborted') return; if (e.error === 'no-speech' && opts.continuous) return; failed = true; opts.onError(e.error); };
  rec.onend = () => { if (wanted && opts.continuous && !failed) { try { rec.start(); return; } catch { /* fall through */ } } wanted = false; opts.onEnd(); };
  try { rec.start(); } catch { failed = true; window.setTimeout(() => { opts.onError('service-not-allowed'); opts.onEnd(); }, 0); }
  return { stop: () => { wanted = false; try { rec.stop(); } catch { /* already stopped */ } } };
}
