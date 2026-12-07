import { Button, Field, Select } from '@cat/ui';
import { useEffect, useRef, useState } from 'react';
import { WidgetFrame, type WidgetChromeProps } from '../widgets/WidgetFrame';
import { browserMediaApi, describeMediaError, stillFileName, type MediaApi } from './media-api';

export interface DocumentCameraWidgetProps extends WidgetChromeProps {
  /** Browser media access; replaced in tests. */
  readonly media?: MediaApi;
}

type Phase =
  | { readonly kind: 'off' }
  | { readonly kind: 'asking' }
  | { readonly kind: 'live'; readonly stream: MediaStream }
  | { readonly kind: 'error'; readonly message: string };

const stopTracks = (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop());

/**
 * Document camera (visualiser) view (A4-T9). The camera starts only when the teacher asks, with the
 * browser's own permission prompt. The picture stays on this device; a still can be saved to the
 * device. Placing a still on the board needs the asset upload path (see classroom.md).
 */
export function DocumentCameraWidget({
  onClose,
  framed,
  media: mediaProp,
}: DocumentCameraWidgetProps) {
  const [media] = useState(() => mediaProp ?? browserMediaApi());
  const unsupported = media.cameraUnsupported();
  const [phase, setPhase] = useState<Phase>({ kind: 'off' });
  const [cameras, setCameras] = useState<readonly { deviceId: string; label: string }[]>([]);
  const [cameraId, setCameraId] = useState('');
  const [frozen, setFrozen] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [mirrored, setMirrored] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const video = useRef<HTMLVideoElement | null>(null);
  /** False once the widget has closed, so a late permission grant does not leave the camera on. */
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const live = phase.kind === 'live' ? phase.stream : null;

  // Attach the stream; stop the camera when it changes or the widget closes.
  useEffect(() => {
    const el = video.current;
    if (!live || !el) return;
    el.srcObject = live;
    void el.play().catch(() => undefined);
    return () => {
      el.srcObject = null;
      stopTracks(live);
    };
  }, [live]);

  const start = async (deviceId = cameraId) => {
    setPhase({ kind: 'asking' });
    setFrozen(false);
    try {
      const stream = await media.getUserMedia({
        audio: false,
        video: deviceId
          ? { deviceId: { exact: deviceId } }
          : { width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (!open.current) {
        stopTracks(stream);
        return;
      }
      setPhase({ kind: 'live', stream });
      setAnnouncement('Camera on');
      // Labels are only available after permission is granted.
      setCameras(await media.listCameras().catch(() => []));
    } catch (error) {
      setPhase({ kind: 'error', message: describeMediaError(error, 'camera') });
      setAnnouncement('Camera did not start');
    }
  };

  const toggleFreeze = () => {
    const el = video.current;
    if (!el) return;
    if (frozen) void el.play().catch(() => undefined);
    else el.pause();
    setFrozen(!frozen);
    setAnnouncement(frozen ? 'Live picture' : 'Picture frozen');
  };

  const saveStill = async () => {
    const el = video.current;
    if (!el) return;
    const blob = await media.captureFrame(el, rotation, mirrored);
    if (!blob) {
      setAnnouncement('No picture to save yet');
      return;
    }
    media.saveFile(blob, stillFileName(new Date()));
    setAnnouncement('Still saved');
  };

  return (
    <WidgetFrame
      title="Document camera"
      {...(onClose ? { onClose } : {})}
      {...(framed === undefined ? {} : { framed })}
    >
      {unsupported ? (
        <p role="status">Not available: {unsupported}</p>
      ) : (
        <>
          {live ? (
            <div className="grid gap-2">
              <div className="grid place-items-center overflow-hidden rounded-md bg-black">
                <video
                  ref={video}
                  muted
                  playsInline
                  aria-label={`Document camera picture${frozen ? ', frozen' : ''}`}
                  className="max-h-80 w-full object-contain"
                  style={{
                    transform: `rotate(${rotation}deg)${mirrored ? ' scaleX(-1)' : ''}`,
                  }}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="primary"
                  aria-pressed={frozen}
                  onClick={toggleFreeze}
                >
                  Freeze
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    const next = (rotation + 90) % 360;
                    setRotation(next);
                    setAnnouncement(`Rotated to ${next} degrees`);
                  }}
                >
                  Rotate 90°
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  aria-pressed={mirrored}
                  onClick={() => setMirrored(!mirrored)}
                >
                  Mirror
                </Button>
                <Button type="button" variant="secondary" onClick={() => void saveStill()}>
                  Save still to this device
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setPhase({ kind: 'off' });
                    setAnnouncement('Camera off');
                  }}
                >
                  Stop camera
                </Button>
              </div>
              {cameras.length > 1 && (
                <Field label="Camera">
                  {(control) => (
                    <Select
                      {...control}
                      value={cameraId || (live.getVideoTracks()[0]?.getSettings().deviceId ?? '')}
                      options={cameras.map((c) => ({ value: c.deviceId, label: c.label }))}
                      onValueChange={(id) => {
                        setCameraId(id);
                        void start(id);
                      }}
                    />
                  )}
                </Field>
              )}
            </div>
          ) : (
            <>
              <p className="text-sm text-text-subtle">
                Your browser asks before the camera turns on. The picture stays on this device.
              </p>
              <Button
                type="button"
                variant="primary"
                disabled={phase.kind === 'asking'}
                onClick={() => void start()}
              >
                {phase.kind === 'asking' ? 'Waiting for the browser…' : 'Start camera'}
              </Button>
            </>
          )}
          {phase.kind === 'error' && (
            <p role="alert" className="text-sm text-danger">
              {phase.message}
            </p>
          )}
        </>
      )}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
    </WidgetFrame>
  );
}
