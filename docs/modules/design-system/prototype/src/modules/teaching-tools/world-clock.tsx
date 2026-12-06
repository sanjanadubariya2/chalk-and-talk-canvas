/** World clock: local time in cities around the world, from the device clock and the browser's time-zone data. */
import { Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { BoardApi } from '../canvas-engine/plugin';
import { Button } from '../ui';
import { buildTable, lookFor } from './builders';

const DEFAULT: [string, string][] = [['New Delhi', 'Asia/Kolkata'], ['London', 'Europe/London'], ['New York', 'America/New_York'], ['Tokyo', 'Asia/Tokyo'], ['Sydney', 'Australia/Sydney'], ['Nairobi', 'Africa/Nairobi']];
const MORE: [string, string][] = [['Dubai', 'Asia/Dubai'], ['Singapore', 'Asia/Singapore'], ['Beijing', 'Asia/Shanghai'], ['Moscow', 'Europe/Moscow'], ['Paris', 'Europe/Paris'], ['Cairo', 'Africa/Cairo'], ['Lagos', 'Africa/Lagos'], ['São Paulo', 'America/Sao_Paulo'], ['Mexico City', 'America/Mexico_City'], ['Los Angeles', 'America/Los_Angeles'], ['Auckland', 'Pacific/Auckland'], ['Dhaka', 'Asia/Dhaka'], ['Karachi', 'Asia/Karachi'], ['Kathmandu', 'Asia/Kathmandu'], ['Colombo', 'Asia/Colombo']];

function cityTime(tz: string, now: Date) {
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(now);
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short' }).format(now);
  const off = new Intl.DateTimeFormat('en-GB', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(now).find((p) => p.type === 'timeZoneName')?.value ?? '';
  const hour = Number(time.slice(0, 2));
  return { time, day, off: off.replace('GMT', 'UTC'), daylight: hour >= 6 && hour < 18 };
}
export function WorldClockBody({ api }: { api: BoardApi }) {
  const [cities, setCities] = useState(DEFAULT);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 15_000); return () => window.clearInterval(t); }, []);
  const [add, setAdd] = useState(MORE[0]![1]);
  const rows = cities.map(([name, tz]) => ({ name, tz, ...cityTime(tz, now) }));
  return (
    <div className="grid gap-3 p-3">
      <ul className="grid gap-1.5">
        {rows.map((r) => (
          <li key={r.tz} className="flex items-center gap-3 rounded-md bg-surface-2 px-3 py-2">
            <span aria-hidden="true" className="text-lg">{r.daylight ? '☀️' : '🌙'}</span>
            <span className="flex-1"><b className="block text-sm">{r.name}</b><span className="text-xs text-ink-3">{r.off} · {r.day}</span></span>
            <span className="text-2xl font-semibold tabular">{r.time}</span>
            <button type="button" className="icon-btn" aria-label={`Remove ${r.name}`} onClick={() => setCities(cities.filter(([, z]) => z !== r.tz))}><X /></button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <select aria-label="City to add" className="input text-sm flex-1" value={add} onChange={(e) => setAdd(e.target.value)}>{MORE.filter(([, z]) => !cities.some(([, c]) => c === z)).map(([n, z]) => <option key={z} value={z}>{n}</option>)}</select>
        <Button icon={<Plus />} onClick={() => { const c = MORE.find(([, z]) => z === add); if (c && !cities.some(([, z]) => z === c[1])) setCities([...cities, c]); }}>Add</Button>
      </div>
      <Button variant="primary" onClick={() => api.place(buildTable([['City', 'Local time', 'Day', 'UTC offset'], ...rows.map((r) => [r.name, r.time, r.day, r.off])], lookFor(api.ink, api.surface), { header: true }), 'World clock')}>Put on board</Button>
      <p className="text-xs text-ink-3">Times come from this device’s clock and the browser’s time-zone data, so they work offline.</p>
    </div>
  );
}
