import { Button, Switch } from '@cat/ui';
import { useEffect, useRef, useState } from 'react';
import { describeDuration, formatClock } from '../timer/timer';
import { defaultNow, useClock, type Now } from '../widgets/use-clock';
import { WidgetFrame, type WidgetChromeProps } from '../widgets/WidgetFrame';
import {
  browserMediaApi,
  CAPTURE_STILL_ERRORS,
  describeMediaError,
  formatBytes,
  recordingFileName,
  type MediaApi,
  type RecorderLike,
} from './media-api';

export interface ScreenRecorderWidgetProps extends WidgetChromeProps {
  /** Browser media access; replaced in tests. */
  readonly media?: MediaApi;
  readonly now?: Now;
  /**
   * Receives a PNG of the shared screen when the teacher presses "Capture still" during a
   * recording. The host places it on the board (Agent 1, picture import); nothing is kept here.
   * A rejected promise is reported as "not added". Without this prop the action is not offered.
   */
  readonly onCaptureStill?: (still: Blob) => void | Promise<void>;
}

type Phase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'asking' }
  | { readonly kind: 'recording'; readonly startedAt: number }
  | {
      readonly kind: 'done';
      readonly blob: Blob;
      readonly url: string;
      readonly durationMs: number;
    }
  | { readonly kind: 'error'; readonly message: string };

const stopTracks = (stream: MediaStream | null) => stream?.getTracks().forEach((t) => t.stop());

/**
 * Screen recording with the browser's own screen-sharing prompt (A4-T9). The recording stays in
 * memory on this device until the teacher saves or discards it: nothing is uploaded.
 */
export function ScreenRecorderWidget({
  onClose,
  framed,
  media: mediaProp,
  now = defaultNow,
  onCaptureStill,
}: ScreenRecorderWidgetProps) {
  const [media] = useState(() => mediaProp ?? browserMediaApi());
  const unsupported = media.screenRecordingUnsupported();
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [withMic, setWithMic] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const [capturing, setCapturing] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const streams = useRef<MediaStream[]>([]);
  const recorder = useRef<RecorderLike | null>(null);
  const url = useRef<string | null>(null);
  /** False once the widget has closed, so a late permission grant does not start capture. */
  const open = useRef(true);

  useClock(phase.kind === 'recording', now, (t) => {
    if (phase.kind === 'recording') setElapsed(t - phase.startedAt);
  });

  const release = () => {
    streams.current.forEach(stopTracks);
    streams.current = [];
  };
  const discard = () => {
    if (url.current) media.revokeObjectURL(url.current);
    url.current = null;
  };
  // Closing the widget stops capture and frees the recording. `media` never changes.
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      const r = recorder.current;
      recorder.current = null;
      if (r) {
        r.onstop = null;
        r.stop();
      }
      streams.current.forEach(stopTracks);
      streams.current = [];
      if (url.current) media.revokeObjectURL(url.current);
      url.current = null;
    };
  }, [media]);

  /** One frame of the active screen share, handed to the host. The recording carries on. */
  const captureStill = async () => {
    const track = streams.current[0]?.getVideoTracks()[0];
    if (!track || !onCaptureStill || capturing) return;
    setCapturing(true);
    setCaptureError(null);
    const fail = (message: string) => {
      setCaptureError(message);
      setAnnouncement('Still not added');
    };
    try {
      let still: Blob | null;
      try {
        still = await media.grabFrame(track);
      } catch {
        still = null;
      }
      if (!open.current) return;
      if (!still) {
        fail(CAPTURE_STILL_ERRORS.noFrame);
        return;
      }
      try {
        await onCaptureStill(still);
      } catch {
        if (open.current) fail(CAPTURE_STILL_ERRORS.notAdded);
        return;
      }
      if (open.current) setAnnouncement('Still captured');
    } finally {
      if (open.current) setCapturing(false);
    }
  };

  const start = async () => {
    discard();
    setCaptureError(null);
    setPhase({ kind: 'asking' });
    let display: MediaStream;
    try {
      display = await media.getDisplayMedia({ video: true, audio: !withMic });
    } catch (error) {
      setPhase({ kind: 'error', message: describeMediaError(error, 'screen') });
      setAnnouncement('Recording did not start');
      return;
    }
    if (!open.current) {
      stopTracks(display);
      return;
    }
    const tracks = [...display.getVideoTracks()];
    streams.current = [display];
    if (withMic) {
      try {
        const mic = await media.getUserMedia({ audio: true });
        streams.current.push(mic);
        if (!open.current) {
          release();
          return;
        }
        tracks.push(...mic.getAudioTracks());
      } catch (error) {
        release();
        setPhase({ kind: 'error', message: describeMediaError(error, 'microphone') });
        setAnnouncement('Recording did not start');
        return;
      }
    } else {
      tracks.push(...display.getAudioTracks());
    }
    const chunks: Blob[] = [];
    const r = media.createRecorder(tracks);
    recorder.current = r;
    const startedAt = now();
    r.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    r.onstop = () => {
      recorder.current = null;
      release();
      const blob = new Blob(chunks, { type: r.mimeType || 'video/webm' });
      const objectUrl = media.createObjectURL(blob);
      url.current = objectUrl;
      const durationMs = now() - startedAt;
      setPhase({ kind: 'done', blob, url: objectUrl, durationMs });
      setAnnouncement(`Recording stopped after ${describeDuration(durationMs)}`);
    };
    // Stopping from the browser's own "Stop sharing" bar ends the recording too.
    display.getVideoTracks().forEach((t) =>
      t.addEventListener('ended', () => {
        if (recorder.current === r) r.stop();
      }),
    );
    r.start(1000);
    setElapsed(0);
    setPhase({ kind: 'recording', startedAt });
    setAnnouncement('Recording');
  };

  return (
    <WidgetFrame
      title="Screen recording"
      {...(onClose ? { onClose } : {})}
      {...(framed === undefined ? {} : { framed })}
    >
      {unsupported ? (
        <p role="status">Not available: {unsupported}</p>
      ) : (
        <>
          <p className="text-sm text-text-subtle">
            Your browser asks what to share. The recording stays on this device until you save or
            discard it. It is not uploaded.
          </p>
          <div className="flex items-center gap-2 text-sm">
            <Switch
              checked={withMic}
              disabled={phase.kind === 'recording' || phase.kind === 'asking'}
              onCheckedChange={setWithMic}
              aria-label="Include microphone"
            />
            <span aria-hidden="true">Include microphone</span>
          </div>
          {phase.kind === 'recording' ? (
            <div className="grid justify-items-center gap-2">
              <p className="text-2xl font-semibold tabular-nums">
                <span aria-hidden="true" className="me-2 text-danger">
                  ●
                </span>
                Recording {formatClock(elapsed)}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button type="button" variant="primary" onClick={() => recorder.current?.stop()}>
                  Stop recording
                </Button>
                {onCaptureStill && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={capturing}
                    onClick={() => void captureStill()}
                  >
                    {capturing ? 'Capturing…' : 'Capture still'}
                  </Button>
                )}
              </div>
              {captureError && (
                <p role="alert" className="text-sm text-danger">
                  {captureError}
                </p>
              )}
            </div>
          ) : (
            <Button
              type="button"
              variant="primary"
              disabled={phase.kind === 'asking'}
              onClick={() => void start()}
            >
              {phase.kind === 'asking' ? 'Waiting for the browser…' : 'Start recording'}
            </Button>
          )}
          {phase.kind === 'error' && (
            <p role="alert" className="text-sm text-danger">
              {phase.message}
            </p>
          )}
          {phase.kind === 'done' && (
            <div className="grid gap-2">
              <video
                src={phase.url}
                controls
                className="w-full rounded-md bg-black"
                aria-label="Recording playback"
              />
              <p className="text-sm">
                {formatClock(phase.durationMs)}, {formatBytes(phase.blob.size)}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="primary"
                  onClick={() =>
                    media.saveFile(phase.blob, recordingFileName(new Date(), phase.blob.type))
                  }
                >
                  Save to this device
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    discard();
                    setPhase({ kind: 'idle' });
                    setAnnouncement('Recording discarded');
                  }}
                >
                  Discard
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
    </WidgetFrame>
  );
}
