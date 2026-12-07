import { IconButton, Icons, cn, useToast } from '@cat/ui';
import { useEffect, useRef, useState } from 'react';
import { useAppT } from '../../i18n/use-app-t';
import { barClass } from '../bar-class';
import { useBoardRuntime } from '../board-runtime';
import { useBoardUi } from '../board-ui-store';
import type { ReplaySession } from '../canvas/replay';

/** Time between items while playing. */
export const REPLAY_STEP_MS = 700;

/**
 * Replay drawing (A1-T14): the page on screen is shown item by item in the order it was made,
 * through the canvas's view-only display filter (CR-A1-10). Nothing is saved and the document
 * doesn't change; the canvas takes no edits until replay stops. Any change to the board (for
 * example Undo in the top bar) stops it. Shown while the board UI store holds a replay.
 */
export function ReplayBar() {
  const session = useBoardUi((s) => s.replay);
  // Keyed by the session, so a new replay starts from nothing, playing.
  return session ? <ReplayControls key={sessionKey(session)} session={session} /> : null;
}

const sessionKeys = new WeakMap<ReplaySession, number>();
let nextSessionKey = 0;
function sessionKey(session: ReplaySession): number {
  let key = sessionKeys.get(session);
  if (key === undefined) {
    key = nextSessionKey += 1;
    sessionKeys.set(session, key);
  }
  return key;
}

function ReplayControls({ session }: { session: ReplaySession }) {
  const t = useAppT();
  const toast = useToast();
  const { runtime } = useBoardRuntime();
  const setReplay = useBoardUi((s) => s.setReplay);
  const [count, setCount] = useState(0);
  const [playing, setPlaying] = useState(true);
  const stopRef = useRef<HTMLButtonElement>(null);
  const total = session.total;
  const atEnd = count >= total;

  // Stop gets focus, so Enter or Space ends the replay straight away.
  useEffect(() => {
    stopRef.current?.focus();
  }, []);

  // Any change to the board (Undo in the top bar, a change from elsewhere) stops the replay.
  useEffect(() => {
    return runtime?.engine.commands.history.subscribe(() => {
      toast({ title: t('replay.changed') });
      setReplay(null);
    });
  }, [runtime, toast, t, setReplay]);

  useEffect(() => {
    session.show(count);
  }, [session, count]);

  useEffect(() => {
    if (!playing || atEnd) return;
    const timer = window.setTimeout(() => setCount((c) => c + 1), REPLAY_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [playing, atEnd, count]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReplay(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setReplay]);

  const step = (by: number) => {
    setPlaying(false);
    setCount((c) => Math.max(0, Math.min(total, c + by)));
  };
  const position = t('replay.step', { count, total });

  return (
    <div
      role="toolbar"
      aria-label={t('replay.bar')}
      className={cn(barClass, 'pointer-events-auto flex items-center gap-1 p-1.5')}
    >
      <IconButton
        label={t('replay.restart')}
        icon={<Icons.RotateCcw />}
        onClick={() => {
          setCount(0);
          setPlaying(true);
        }}
      />
      <IconButton label={t('replay.back')} icon={<Icons.StepBack />} onClick={() => step(-1)} />
      {playing && !atEnd ? (
        <IconButton
          label={t('replay.pause')}
          icon={<Icons.Pause />}
          onClick={() => setPlaying(false)}
        />
      ) : (
        <IconButton
          label={t('replay.play')}
          icon={<Icons.Play />}
          onClick={() => {
            if (atEnd) setCount(0);
            setPlaying(true);
          }}
        />
      )}
      <IconButton
        label={t('replay.forward')}
        icon={<Icons.StepForward />}
        onClick={() => step(1)}
      />
      <input
        type="range"
        min={0}
        max={total}
        value={count}
        aria-label={t('replay.position')}
        aria-valuetext={position}
        className="mx-2 w-32 accent-primary sm:w-48"
        onChange={(e) => {
          setPlaying(false);
          setCount(Number(e.currentTarget.value));
        }}
      />
      <span className="min-w-24 px-1 text-sm tabular-nums text-text-muted">{position}</span>
      <IconButton
        ref={stopRef}
        label={t('replay.stop')}
        icon={<Icons.X />}
        onClick={() => setReplay(null)}
      />
    </div>
  );
}
