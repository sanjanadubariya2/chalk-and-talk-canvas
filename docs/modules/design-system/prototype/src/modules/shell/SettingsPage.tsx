/** Settings: appearance, device, language, input and connection status. Everything here is per device. */
import { Check, Laptop, Monitor, Moon, Presentation, Sun, Tablet, Wifi, WifiOff, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { LANGS, type Lang } from '../../i18n';
import { Button, cx, Dialog, ProtoTag, Segmented, Switch } from '../ui';
import { useStore, type AiState, type DensityPref, type ThemePref, type TraySide } from './store';

function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 py-4 border-t border-line first:border-t-0">
      <div className="grid gap-0.5 flex-1 min-w-[220px]"><span className="font-semibold">{title}</span>{hint && <span className="text-sm text-ink-3">{hint}</span>}</div>
      <div>{children}</div>
    </div>
  );
}
function Card({ title, children }: { title: string; children: ReactNode }) {
  return <section className="card px-5 py-2"><h2 className="text-lg pt-3 pb-1">{title}</h2>{children}</section>;
}
function Status({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <li className="flex items-start gap-3 py-2">
      <span className={cx('w-6 h-6 rounded-full grid place-items-center flex-none', ok ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning')}>{ok ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}</span>
      <span className="grid"><span className="font-semibold text-sm">{label}</span><span className="text-sm text-ink-3">{detail}</span></span>
    </li>
  );
}

export function SettingsPage() {
  const { prefs, setPref, density, save, boards, clearSaved } = useStore();
  const [confirmClear, setConfirmClear] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => { const a = () => setOnline(true), b = () => setOnline(false); window.addEventListener('online', a); window.addEventListener('offline', b); return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); }; }, []);
  return (
    <div className="grid gap-5 pb-12 max-w-3xl">
      <header className="grid gap-1"><h1 className="text-3xl">Settings</h1><p className="text-sm text-ink-2">Saved on this device. Board backgrounds are set per page on the board, not here.</p></header>
      <Card title="Appearance">
        <Row title="App appearance" hint="Light, Dark, or Auto to follow the device. Pages keep their own Paper, Graphite or Chalkboard background.">
          <Segmented<ThemePref> label="App appearance" value={prefs.theme} onChange={(v) => setPref('theme', v)} options={[{ value: 'light', label: 'Light', icon: <Sun /> }, { value: 'dark', label: 'Dark', icon: <Moon /> }, { value: 'system', label: 'Auto', icon: <Monitor /> }]} />
        </Row>
        <Row title="Language" hint="Main navigation, dock and sidebar. Full translation is still to come.">
          <select aria-label="Language" className="input w-44" value={prefs.lang} onChange={(e) => setPref('lang', e.target.value as Lang)}>{LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select>
        </Row>
        <Row title="Low-power mode" hint="Turns off animations and effects for older interactive panels.">
          <Switch label="Low-power mode" checked={prefs.lowPower} onChange={(v) => setPref('lowPower', v)} />
        </Row>
      </Card>
      <Card title="Device">
        <Row title="Screen and touch size" hint={<>Automatic picks Flat panel on large touch screens and Tablet on other touch screens. Now: <b>{density === 'panel' ? 'Interactive flat panel' : density === 'comfortable' ? 'Tablet' : 'Laptop'}</b>.</>}>
          <Segmented<DensityPref> label="Screen and touch size" value={prefs.density} onChange={(v) => setPref('density', v)} options={[{ value: 'auto', label: 'Automatic' }, { value: 'compact', label: 'Laptop', icon: <Laptop /> }, { value: 'comfortable', label: 'Tablet', icon: <Tablet /> }, { value: 'panel', label: 'Flat panel', icon: <Presentation /> }]} />
        </Row>
        <Row title="Dock position" hint="Put the tools on the side you stand at, or along the bottom.">
          <Segmented<TraySide> label="Dock position" value={prefs.traySide} onChange={(v) => setPref('traySide', v)} options={[{ value: 'auto', label: 'Automatic' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }, { value: 'bottom', label: 'Bottom' }]} />
        </Row>
        <Row title="Draw with stylus only" hint="Fingers pan and pinch to zoom; only the pen draws. Stops your palm leaving marks on a flat panel.">
          <Switch label="Draw with stylus only" checked={prefs.penOnly} onChange={(v) => setPref('penOnly', v)} />
        </Row>
      </Card>
      <Card title="Helpers">
        <Row title="Palm eraser" hint="On a touch screen, rubbing with the side of your hand erases, whatever tool is selected.">
          <Switch label="Palm eraser" checked={prefs.palmErase} onChange={(v) => setPref('palmErase', v)} />
        </Row>
        <Row title="Snap to the grid" hint="Moved items and new shapes jump to the page grid, so diagrams line up.">
          <Switch label="Snap to the grid" checked={prefs.snap} onChange={(v) => setPref('snap', v)} />
        </Row>
      </Card>
      <Card title="Accessibility">
        <Row title="Easy-read text" hint="More space between letters, words and lines in the interface, and no slanted text. Board content is not changed.">
          <Switch label="Easy-read text" checked={prefs.easyRead} onChange={(v) => setPref('easyRead', v)} />
        </Row>
        <Row title="High contrast" hint="Stronger borders, darker secondary text and thicker focus rings.">
          <Switch label="High contrast" checked={prefs.highContrast} onChange={(v) => setPref('highContrast', v)} />
        </Row>
        <Row title="Reduce motion" hint="Stops animations and moving effects. Follows the device setting as well.">
          <Switch label="Reduce motion" checked={prefs.reduceMotion} onChange={(v) => setPref('reduceMotion', v)} />
        </Row>
      </Card>
      <Card title="Saved data">
        <Row title="Boards on this device" hint={save === 'unavailable' ? 'This browser blocks storage here, so boards last only until the page is closed.' : 'Boards are saved in this browser on this device as you work. Clearing removes them and restores the sample boards.'}>
          <Button variant="secondary" disabled={save === 'unavailable'} onClick={() => setConfirmClear(true)}>Clear saved data…</Button>
        </Row>
      </Card>
      <Dialog open={confirmClear} onOpenChange={setConfirmClear} title="Clear saved boards?" description={`This removes all ${boards.length} boards saved in this browser, and cannot be undone. Export any board you want to keep first (Share, Board file).`}
        footer={<><Button onClick={() => setConfirmClear(false)}>Keep boards</Button><Button variant="danger" onClick={() => { void clearSaved(); setConfirmClear(false); }}>Clear saved data</Button></>} />
      <Card title="Connection and services">
        <ul className="py-2">
          <Status ok={online} label={online ? 'Online' : 'Offline'} detail={online ? 'Web search, YouTube, meetings and translation can open.' : 'Drawing and teaching tools keep working; web tools wait for a connection.'} />
          <Status ok={save !== 'unavailable'} label="Saved on this device" detail={save !== 'unavailable' ? 'Boards are kept in this browser, so a reload or a lost connection keeps your work.' : 'This browser blocks storage here.'} />
          <Status ok={false} label="Saving to your account" detail="Not connected in this prototype: boards stay on this device. Production saves to the server with local recovery." />
          <Status ok={prefs.aiState === 'ready'} label="Teaching Copilot" detail={prefs.aiState === 'ready' ? 'Shown with scripted replies in this prototype (labelled in the panel).' : 'Shown as “not configured”, as it will be on servers without an AI provider.'} />
          <Status ok={false} label="Sharing and school storage" detail="Need the sharing and storage services; the prototype says so where they appear." />
        </ul>
        <div className="flex items-center gap-2 text-xs text-ink-3 pb-3">{online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}Status updates live when the connection changes.</div>
      </Card>
      <Card title="Prototype review switches">
        <Row title="Copilot state" hint={<ProtoTag>Review only</ProtoTag>}>
          <Segmented<AiState> label="Copilot state" value={prefs.aiState} onChange={(v) => setPref('aiState', v)} options={[{ value: 'ready', label: 'Ready' }, { value: 'not-configured', label: 'Not configured' }, { value: 'error', label: 'Error' }]} />
        </Row>
        <Row title="First-run home" hint="Shows the empty state on the Boards screen."><Switch label="First-run home" checked={prefs.emptyHome} onChange={(v) => setPref('emptyHome', v)} /></Row>
      </Card>
    </div>
  );
}
