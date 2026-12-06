/** Insert → Files and Web: play a local video or sound, and put a web link on the page. Nothing is uploaded. */
import { Camera, ExternalLink, Link2, Video } from 'lucide-react';
import { useRef, useState } from 'react';
import type { BoardApi } from '../canvas-engine/plugin';
import { Button } from '../ui';
import { T } from '../teaching-tools/builders';
import { youtubeId } from './media';

/** Object URLs for files chosen this session, keyed by the window parameter. */
export const mediaFiles = new Map<string, { url: string; name: string; kind: 'video' | 'audio' }>();

export function PlayerBody({ api, param }: { api: BoardApi; param?: string }) {
  const m = param ? mediaFiles.get(param) : undefined;
  const v = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState('');
  if (!m) return <p className="p-4 text-sm text-ink-3">Choose a video or sound file from Insert → Files.</p>;
  const frame = () => {
    const el = v.current; if (!el || !el.videoWidth) { setMsg('Play the video to the frame you want first.'); return; }
    const c = document.createElement('canvas'); c.width = el.videoWidth; c.height = el.videoHeight;
    try { c.getContext('2d')!.drawImage(el, 0, 0); api.placeImage(c.toDataURL('image/jpeg', 0.9), c.width, c.height, `Frame from ${m.name}`); setMsg(''); }
    catch { setMsg('This video does not allow frames to be copied.'); }
  };
  return (
    <div className="grid gap-3 p-3">
      <p className="text-sm font-semibold truncate" title={m.name}>{m.name}</p>
      {m.kind === 'video'
        ? <video ref={v} src={m.url} controls className="w-full rounded-md bg-[#000] max-h-[50dvh]" aria-label={m.name} />
        : <audio src={m.url} controls className="w-full" aria-label={m.name} />}
      {m.kind === 'video' && <Button icon={<Camera />} onClick={frame}>Put this frame on the board</Button>}
      {msg && <p className="text-xs text-warning" role="status">{msg}</p>}
      <p className="text-xs text-ink-3">Plays from this device only and is not saved with the board. Keeping media with boards needs the asset API (A3-T4).</p>
    </div>
  );
}

export function WebLinkBody({ api, open }: { api: BoardApi; open: (id: 'youtube', param?: string) => void }) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const parsed = (() => { try { const u = new URL(/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`); return u.hostname.includes('.') ? u : null; } catch { return null; } })();
  const yt = parsed && youtubeId(parsed.href);
  return (
    <div className="grid gap-3 p-3">
      <label className="grid gap-1 text-xs text-ink-3">Web address<input id="weblink-url" className="input text-sm" inputMode="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} /></label>
      <label className="grid gap-1 text-xs text-ink-3">Label (optional)<input className="input text-sm" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example: Practice questions" /></label>
      {url.trim() && !parsed && <p className="text-xs text-warning" role="status">That does not look like a web address.</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" icon={<Link2 />} disabled={!parsed} onClick={() => parsed && api.place([T(`🔗 ${title ? `${title}\n` : ''}${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}`, 0, 32, 28, api.ink, { underline: !title })], 'Web link')}>Put link on board</Button>
        <a className={`btn btn-secondary ${parsed ? '' : 'pointer-events-none opacity-50'}`} href={parsed?.href ?? '#'} target="_blank" rel="noopener noreferrer" aria-disabled={!parsed}><ExternalLink />Open in new tab</a>
      </div>
      {yt && <Button icon={<Video />} onClick={() => open('youtube', parsed!.href)}>Play in the YouTube window</Button>}
      <p className="text-xs text-ink-3">The board shows the address, not the website: most sites block being shown inside other apps. Open it in a new tab to show the class.</p>
    </div>
  );
}
