/**
 * Browser media access for the screen recorder and document camera (A4-T9). Everything stays on
 * the device: nothing here uploads. The widgets take a `MediaApi` so tests can replace the browser.
 */

export interface RecorderLike {
  readonly mimeType: string;
  start(timesliceMs?: number): void;
  stop(): void;
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
}

export interface MediaApi {
  /** Why the feature cannot work here, or `null` when it can. */
  screenRecordingUnsupported(): string | null;
  cameraUnsupported(): string | null;
  /** Shows the browser's own screen-sharing prompt. */
  getDisplayMedia(options: DisplayMediaStreamOptions): Promise<MediaStream>;
  /** Shows the browser's own camera or microphone prompt. */
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
  listCameras(): Promise<readonly { deviceId: string; label: string }[]>;
  /** Records the given tracks together. */
  createRecorder(tracks: readonly MediaStreamTrack[]): RecorderLike;
  /** A `blob:` URL for a recording made here, for playback. Never a URL from document data. */
  createObjectURL(blob: Blob): string;
  revokeObjectURL(url: string): void;
  /** Saves a file to the device through the browser's download, after a user action. */
  saveFile(blob: Blob, fileName: string): void;
  /** A PNG of the video's current frame, or `null` when there is no frame yet. */
  captureFrame(video: HTMLVideoElement, rotation: number, mirrored: boolean): Promise<Blob | null>;
  /**
   * A PNG of one frame from a live video track, such as the active screen share. `null` when the
   * track has ended or shows no picture within `FRAME_WAIT_MS`. The track keeps running.
   */
  grabFrame(track: MediaStreamTrack): Promise<Blob | null>;
}

/** How long `grabFrame` waits for a live track to show its first frame. */
export const FRAME_WAIT_MS = 2000;

const RECORDING_TYPES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
] as const;

/** The first container the browser can record, or `undefined` to let it choose. */
export function pickRecordingType(isTypeSupported: (type: string) => boolean): string | undefined {
  return RECORDING_TYPES.find((t) => isTypeSupported(t));
}

/** `lesson-recording-2026-12-07-1405.webm`, in local time. */
export function recordingFileName(date: Date, mimeType: string): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  return `lesson-recording-${stamp}.${mimeType.startsWith('video/mp4') ? 'mp4' : 'webm'}`;
}

export function stillFileName(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `camera-still-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}.png`;
}

/**
 * A plain-language message for a failed media request. Denied permission is reported as denied:
 * nothing pretends to be recording or showing a camera.
 */
export function describeMediaError(
  error: unknown,
  device: 'screen' | 'camera' | 'microphone',
): string {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  if (device === 'microphone') {
    return name === 'NotAllowedError' || name === 'SecurityError'
      ? 'Microphone access was not allowed, so nothing is being recorded. Turn off “Include microphone” or allow it, then try again.'
      : 'The microphone could not start, so nothing is being recorded. Turn off “Include microphone” or check the microphone, then try again.';
  }
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return device === 'screen'
        ? 'Screen sharing was not allowed, so nothing is being recorded. To record, choose Start recording again and allow sharing in the browser prompt.'
        : 'Camera access was not allowed. To use the camera, allow it in the browser’s site settings, then choose Start camera again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return device === 'screen'
        ? 'There is nothing to share on this device.'
        : 'No camera was found. Connect a camera or visualiser and try again.';
    case 'NotReadableError':
    case 'AbortError':
      return device === 'screen'
        ? 'The screen could not be captured. Close other recording apps and try again.'
        : 'The camera is busy or could not start. Close other apps that use it and try again.';
    default:
      return device === 'screen' ? 'Recording could not start.' : 'The camera could not start.';
  }
}

/** Plain-words messages for a still that did not reach the board. */
export const CAPTURE_STILL_ERRORS = {
  noFrame:
    'No still was captured because the shared screen has no picture yet. Wait a moment and try again.',
  notAdded: 'The still was captured but could not be added to the board. Try again.',
} as const;

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** A PNG of the video's current frame, turned by `rotation` degrees (quarter turns) and mirrored. */
function frameToPng(
  video: HTMLVideoElement,
  rotation: number,
  mirrored: boolean,
): Promise<Blob | null> {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (w === 0 || h === 0) return Promise.resolve(null);
  const quarter = ((Math.round(rotation / 90) % 4) + 4) % 4;
  const canvas = document.createElement('canvas');
  canvas.width = quarter % 2 === 0 ? w : h;
  canvas.height = quarter % 2 === 0 ? h : w;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((quarter * Math.PI) / 2);
  if (mirrored) ctx.scale(-1, 1);
  ctx.drawImage(video, -w / 2, -h / 2, w, h);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

/** Resolves once the video has a picture, or after `ms` without one. */
function waitForPicture(video: HTMLVideoElement, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener('loadeddata', done);
      video.removeEventListener('resize', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    video.addEventListener('loadeddata', done);
    video.addEventListener('resize', done);
  });
}

/** The real browser implementation. */
export function browserMediaApi(): MediaApi {
  const devices = () => (typeof navigator === 'undefined' ? undefined : navigator.mediaDevices);
  const insecure = () => typeof window !== 'undefined' && !window.isSecureContext;
  return {
    screenRecordingUnsupported() {
      if (insecure()) return 'Screen recording needs a secure (https) connection.';
      if (typeof devices()?.getDisplayMedia !== 'function')
        return 'This browser cannot share the screen.';
      if (typeof MediaRecorder === 'undefined') return 'This browser cannot record video.';
      return null;
    },
    cameraUnsupported() {
      if (insecure()) return 'The camera needs a secure (https) connection.';
      if (typeof devices()?.getUserMedia !== 'function') return 'This browser cannot use a camera.';
      return null;
    },
    getDisplayMedia: (options) => {
      const md = devices();
      return md
        ? md.getDisplayMedia(options)
        : Promise.reject(new DOMException('', 'NotFoundError'));
    },
    getUserMedia: (constraints) => {
      const md = devices();
      return md
        ? md.getUserMedia(constraints)
        : Promise.reject(new DOMException('', 'NotFoundError'));
    },
    async listCameras() {
      const md = devices();
      if (!md) return [];
      const all = await md.enumerateDevices();
      return all
        .filter((d) => d.kind === 'videoinput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` }));
    },
    createRecorder(tracks) {
      const mimeType = pickRecordingType((t) => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(
        new MediaStream([...tracks]),
        mimeType ? { mimeType } : undefined,
      );
      const adapter: RecorderLike = {
        get mimeType() {
          return recorder.mimeType;
        },
        start: (timesliceMs) => recorder.start(timesliceMs),
        // Stopping an inactive recorder throws; stopping twice is harmless here.
        stop: () => {
          if (recorder.state !== 'inactive') recorder.stop();
        },
        ondataavailable: null,
        onstop: null,
      };
      recorder.ondataavailable = (event) => adapter.ondataavailable?.({ data: event.data });
      recorder.onstop = () => adapter.onstop?.();
      return adapter;
    },
    createObjectURL: (blob) => URL.createObjectURL(blob),
    revokeObjectURL: (url) => URL.revokeObjectURL(url),
    saveFile(blob, fileName) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.rel = 'noopener';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
    captureFrame: frameToPng,
    async grabFrame(track) {
      if (track.readyState === 'ended') return null;
      // A detached, muted video element only decodes the frame; it is never shown.
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = new MediaStream([track]);
      try {
        await video.play();
        if (video.videoWidth === 0) await waitForPicture(video, FRAME_WAIT_MS);
        return await frameToPng(video, 0, false);
      } finally {
        video.pause();
        video.srcObject = null;
      }
    },
  };
}
