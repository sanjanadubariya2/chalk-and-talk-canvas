/** Lets a voice command drive the Screen recording window. A command sent before the window mounts waits for it. */
export type RecorderCmd = 'start' | 'stop' | 'pause' | 'resume';
type Listener = (c: RecorderCmd) => void;
const listeners = new Set<Listener>();
let pending: RecorderCmd | null = null;
export const recorderBus = {
  send(c: RecorderCmd) { if (listeners.size) listeners.forEach((l) => l(c)); else pending = c; },
  on(l: Listener) { listeners.add(l); if (pending) { const p = pending; pending = null; window.setTimeout(() => l(p), 0); } return () => { listeners.delete(l); }; },
};
