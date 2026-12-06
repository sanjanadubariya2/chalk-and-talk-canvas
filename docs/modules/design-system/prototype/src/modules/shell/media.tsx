/**
 * Media, web and live-lesson tool windows. Each one either really works in the browser (screen recording,
 * camera, links out to Google) or says plainly what it needs; none fakes a successful connection.
 * Production owner: apps/web integration adapters (an ownership decision is listed in the completion report).
 */
import { recorderBus } from './recorder-bus';
import { AlertTriangle, Camera, Circle, ExternalLink, Globe, Search, Square, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { BoardApi } from '../canvas-engine/plugin';
import { Button, cx } from '../ui';

function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn'; children: React.ReactNode }) {
  return (
    <div className={cx('rounded-md px-3 py-2 text-xs flex gap-2 items-start', tone === 'warn' ? 'bg-warning-soft text-warning' : 'bg-info-soft text-info')}>
      {tone === 'warn' && <AlertTriangle className="w-4 h-4 flex-none mt-px" />}<div>{children}</div>
    </div>
  );
}
function Offline() { return <Notice tone="warn">You are offline. This tool needs the internet; drawing and the teaching tools keep working.</Notice>; }

/* ---------------- YouTube ---------------- */
export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (u.hostname === 'youtu.be') return u.pathname.slice(1) || null;
    if (/(^|\.)youtube\.com$/.test(u.hostname)) {
      if (u.pathname === '/watch') return u.searchParams.get('v');
      const m = /^\/(shorts|embed|live)\/([\w-]{6,})/.exec(u.pathname); if (m) return m[2]!;
    }
  } catch { /* not a URL */ }
  return null;
}
export function YouTubeBody({ api, initialUrl }: { api: BoardApi; initialUrl?: string }) {
  const [url, setUrl] = useState(initialUrl ?? '');
  const [id, setId] = useState<string | null>(() => (initialUrl ? youtubeId(initialUrl) : null));
  const bad = url.trim() !== '' && !youtubeId(url);
  return (
    <div className="grid gap-3 p-3">
      {!api.online && <Offline />}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setId(youtubeId(url)); }}>
        <label className="sr-only" htmlFor="yt-url">YouTube link</label>
        <input id="yt-url" className="input flex-1" placeholder="Paste a YouTube link" value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={bad} />
        <Button type="submit" variant="primary" disabled={!youtubeId(url) || !api.online}>Load</Button>
      </form>
      {bad && <span className="field-error">That doesn't look like a YouTube link. Try youtube.com/watch?v=… or youtu.be/…</span>}
      {id ? (
        <>
          <div className="aspect-video rounded-md overflow-hidden bg-[#000] border border-line">
            <iframe title="YouTube video" className="w-full h-full" src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`}
              allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
          </div>
          <Notice>Plays through YouTube's privacy-enhanced embed. If the player stays black, this environment blocks video embeds (hosted previews often do); the production app allow-lists YouTube.</Notice>
          <a className="btn btn-secondary" href={`https://www.youtube.com/watch?v=${encodeURIComponent(id)}`} target="_blank" rel="noopener noreferrer"><ExternalLink />Open on YouTube</a>
        </>
      ) : (
        <div className="rounded-md border border-dashed border-line-strong grid place-items-center text-center gap-2 p-6 text-sm text-ink-2"><Video className="w-8 h-8 text-ink-3" />Paste a link to show a video next to the board while you teach.</div>
      )}
    </div>
  );
}

/* ---------------- Google search ---------------- */
export function SearchBody({ api, defaultQuery, onSearchNotebooks }: { api: BoardApi; defaultQuery: string; onSearchNotebooks: (q: string) => void }) {
  const [q, setQ] = useState(defaultQuery);
  const enc = encodeURIComponent(q.trim());
  const href = (extra = '') => `https://www.google.com/search?q=${enc}${extra}`;
  return (
    <div className="grid gap-3 p-3">
      {!api.online && <Offline />}
      <label className="relative block">
        <span className="sr-only">Search the web</span>
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
        <input id="web-q" className="input pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="What are you teaching?" />
      </label>
      <div className="grid grid-cols-3 gap-2">
        {[['Web', ''], ['Images', '&tbm=isch'], ['Videos', '&tbm=vid']].map(([label, extra]) => (
          <a key={label} className={cx('btn btn-secondary', (!q.trim() || !api.online) && 'pointer-events-none opacity-50')} aria-disabled={!q.trim() || !api.online}
            href={href(extra)} target="_blank" rel="noopener noreferrer"><Globe />{label}</a>
        ))}
      </div>
      <Notice>Opens Google in a new tab, so you can drag an image back or share that tab in a meeting. Showing results inside the board would need a search API agreement.</Notice>
      <div className="border-t border-line pt-3 grid gap-2">
        <span className="text-sm font-semibold">Or search your notebooks</span>
        <Button icon={<Search />} disabled={!q.trim()} onClick={() => onSearchNotebooks(q.trim())}>Search notebooks for “{q.trim() || '…'}”</Button>
      </div>
    </div>
  );
}

/* ---------------- Translate ---------------- */
const LANGS = [['hi', 'Hindi'], ['ta', 'Tamil'], ['te', 'Telugu'], ['kn', 'Kannada'], ['bn', 'Bengali'], ['mr', 'Marathi'], ['ml', 'Malayalam'], ['gu', 'Gujarati'], ['ur', 'Urdu'], ['es', 'Spanish'], ['fr', 'French'], ['ar', 'Arabic'], ['zh-CN', 'Chinese (Simplified)'], ['en', 'English']] as const;
export function TranslateBody({ api }: { api: BoardApi }) {
  const [text, setText] = useState(api.selectedText ?? '');
  const [to, setTo] = useState('hi');
  useEffect(() => { if (api.selectedText) setText(api.selectedText); }, [api.selectedText]);
  const link = `https://translate.google.com/?sl=auto&tl=${to}&text=${encodeURIComponent(text)}&op=translate`;
  return (
    <div className="grid gap-3 p-3">
      {!api.online && <Offline />}
      <label className="grid gap-1"><span className="field-label">Text</span>
        <textarea id="tr-text" className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a phrase, or select a text box on the board first" />
      </label>
      <label className="grid gap-1"><span className="field-label">Into</span>
        <select id="tr-to" className="input" value={to} onChange={(e) => setTo(e.target.value)}>{LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select>
      </label>
      <Notice tone="warn">In-board translation is not connected: it needs a translation service on the server. Until then, the text opens in Google Translate in a new tab.</Notice>
      <a className={cx('btn btn-primary', (!text.trim() || !api.online) && 'pointer-events-none opacity-50')} aria-disabled={!text.trim() || !api.online} href={link} target="_blank" rel="noopener noreferrer"><ExternalLink />Translate in Google Translate</a>
    </div>
  );
}

/* ---------------- Screen recording ---------------- */
export function RecordBody() {
  const [state, setState] = useState<'idle' | 'recording' | 'paused' | 'done' | 'error'>('idle');
  const viaVoice = useRef(false);
  const [err, setErr] = useState('');
  const [url, setUrl] = useState<string | null>(null);
  const [started, setStarted] = useState(0);
  const [, tick] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  useEffect(() => { if (state !== 'recording') return; const t = window.setInterval(() => tick((n) => n + 1), 500); return () => window.clearInterval(t); }, [state]);
  useEffect(() => () => { stream.current?.getTracks().forEach((t) => t.stop()); if (url) URL.revokeObjectURL(url); }, [url]);
  const start = async () => {
    setErr(''); const voice = viaVoice.current; viaVoice.current = false;
    if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === 'undefined') { setState('error'); setErr('This browser cannot record the screen. Use a current Chrome or Edge.'); return; }
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      stream.current = s;
      const chunks: Blob[] = [];
      const r = new MediaRecorder(s);
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      r.onstop = () => { const b = new Blob(chunks, { type: r.mimeType || 'video/webm' }); setUrl(URL.createObjectURL(b)); setState('done'); s.getTracks().forEach((t) => t.stop()); };
      s.getVideoTracks()[0]?.addEventListener('ended', () => { if (r.state === 'recording') r.stop(); });
      r.start(1000); rec.current = r; setStarted(Date.now()); setState('recording');
    } catch (e) {
      setState('error');
      const name = (e as DOMException).name;
      setErr(voice && (name === 'InvalidStateError' || name === 'NotAllowedError') ? 'Heard “start recording”. Your browser needs one tap to choose what to share: tap Start recording.' : name === 'NotAllowedError' ? 'Screen recording was not allowed. Either the request was cancelled, or this environment (for example an embedded preview) does not permit screen capture. It works in the app in Chrome and Edge.' : name === 'NotSupportedError' ? 'This browser or environment cannot capture the screen (embedded previews and some browsers block it). It works in the app in Chrome and Edge.' : `Could not start recording (${name || 'unknown error'}).`);
    }
  };
  useEffect(() => recorderBus.on((c) => {
    const r = rec.current;
    if (c === 'start') { if (r && (r.state === 'recording' || r.state === 'paused')) return; viaVoice.current = true; void start(); }
    if (c === 'stop' && r && r.state !== 'inactive') r.stop();
    if (c === 'pause' && r?.state === 'recording') { r.pause(); setState('paused'); }
    if (c === 'resume' && r?.state === 'paused') { r.resume(); setState('recording'); }
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const secs = Math.floor((Date.now() - started) / 1000);
  return (
    <div className="grid gap-3 p-3">
      {state === 'recording' || state === 'paused' ? (
        <div className="grid gap-3 justify-items-center">
          <div className="flex items-center gap-2 text-danger font-semibold" aria-live="polite"><Circle className={cx('w-3 h-3 fill-current', state === 'recording' && 'animate-pulse')} />{state === 'paused' ? 'Paused' : 'Recording'} {String(Math.floor(secs / 60)).padStart(2, '0')}:{String(secs % 60).padStart(2, '0')}</div>
          <div className="flex gap-2">
            <Button onClick={() => { const r = rec.current; if (!r) return; if (r.state === 'paused') { r.resume(); setState('recording'); } else { r.pause(); setState('paused'); } }}>{state === 'paused' ? 'Resume' : 'Pause'}</Button>
            <Button variant="danger" icon={<Square />} onClick={() => rec.current?.stop()}>Stop recording</Button>
          </div>
          <p className="text-xs text-ink-3">Voice: say “stop recording”, “pause recording” or “resume recording”.</p>
        </div>
      ) : (
        <Button variant="primary" icon={<Circle />} onClick={start}>{state === 'done' ? 'Record again' : 'Start recording'}</Button>
      )}
      {state === 'error' && <Notice tone="warn">{err}</Notice>}
      {state === 'idle' && <p className="text-xs text-ink-3">You can also say “start recording” in the command bar. Your browser asks what to share: this tab, a window or the whole screen. The recording stays on this device.</p>}
      {state === 'done' && url && (
        <div className="grid gap-2">
          <video src={url} controls className="w-full rounded-md bg-[#000]" />
          <a className="btn btn-secondary" href={url} download={`lesson-${new Date().toISOString().slice(0, 16).replace(':', '-')}.webm`}>Save recording</a>
          <p className="text-xs text-ink-3">Saved as a .webm video. Uploading lessons to storage needs the asset API (A3-T4).</p>
        </div>
      )}
    </div>
  );
}

/* ---------------- Document camera ---------------- */
export function DocCamBody({ api }: { api: BoardApi }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'idle' | 'live' | 'error'>('idle');
  const [err, setErr] = useState('');
  const stream = useRef<MediaStream | null>(null);
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);
  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia) { setState('error'); setErr('This browser cannot use a camera.'); return; }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } } });
      stream.current = s; if (video.current) { video.current.srcObject = s; await video.current.play(); } setState('live');
    } catch (e) {
      setState('error'); const n = (e as DOMException).name;
      setErr(n === 'NotAllowedError' ? 'Camera access was not allowed, or this environment (for example an embedded preview) blocks cameras.' : n === 'NotFoundError' ? 'No camera was found. Connect a visualiser or webcam.' : `Could not start the camera (${n}).`);
    }
  };
  const capture = () => {
    const v = video.current; if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d')!.drawImage(v, 0, 0);
    const w = 640, h = Math.round((w * v.videoHeight) / v.videoWidth);
    api.placeImage(c.toDataURL('image/jpeg', 0.88), w, h, 'Document camera capture');
  };
  return (
    <div className="grid gap-3 p-3">
      <div className="aspect-video rounded-md overflow-hidden bg-[#000] grid place-items-center">
        <video ref={video} muted playsInline className={cx('w-full h-full object-contain', state !== 'live' && 'hidden')} />
        {state !== 'live' && <Camera className="w-10 h-10 text-[#777]" aria-hidden="true" />}
      </div>
      {state === 'error' && <Notice tone="warn">{err}</Notice>}
      {state === 'live'
        ? <div className="grid grid-cols-2 gap-2"><Button variant="primary" icon={<Camera />} onClick={capture}>Capture to board</Button><Button onClick={() => { stream.current?.getTracks().forEach((t) => t.stop()); setState('idle'); }}>Turn off</Button></div>
        : <Button variant="primary" icon={<Camera />} onClick={start}>Turn on camera</Button>}
      <p className="text-xs text-ink-3">The video stays on this device. A capture becomes an image on the page that you can write on.</p>
    </div>
  );
}
