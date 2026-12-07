import { axeViolations } from '@cat/ui/testing';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentCameraWidget } from './DocumentCameraWidget';
import {
  browserMediaApi,
  describeMediaError,
  pickRecordingType,
  recordingFileName,
  stillFileName,
  type MediaApi,
  type RecorderLike,
} from './media-api';
import { ScreenRecorderWidget } from './ScreenRecorderWidget';

/** A fake track: records `stop()` and lets a test fire `ended`. */
function fakeTrack(kind: 'video' | 'audio') {
  const listeners: (() => void)[] = [];
  return {
    kind,
    stopped: false,
    stop() {
      this.stopped = true;
    },
    addEventListener(_type: string, fn: () => void) {
      listeners.push(fn);
    },
    end() {
      listeners.forEach((fn) => fn());
    },
    getSettings: () => ({ deviceId: 'cam-1' }),
  };
}
type FakeTrack = ReturnType<typeof fakeTrack>;

function fakeStream(tracks: FakeTrack[]): MediaStream {
  return {
    getTracks: () => tracks,
    getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
    getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
  } as unknown as MediaStream;
}

class FakeRecorder implements RecorderLike {
  mimeType = 'video/webm';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  started = false;
  constructor(readonly tracks: readonly MediaStreamTrack[]) {}
  start() {
    this.started = true;
  }
  stop() {
    this.ondataavailable?.({ data: new Blob(['frame'], { type: 'video/webm' }) });
    this.onstop?.();
  }
}

const denied = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));

function fakeMedia(overrides: Partial<MediaApi> = {}) {
  const recorders: FakeRecorder[] = [];
  const api: MediaApi & { recorders: FakeRecorder[] } = {
    recorders,
    screenRecordingUnsupported: () => null,
    cameraUnsupported: () => null,
    getDisplayMedia: vi.fn(() =>
      Promise.resolve(fakeStream([fakeTrack('video'), fakeTrack('audio')])),
    ),
    getUserMedia: vi.fn(() => Promise.resolve(fakeStream([fakeTrack('video')]))),
    listCameras: vi.fn(() => Promise.resolve([{ deviceId: 'cam-1', label: 'Desk camera' }])),
    createRecorder: (tracks) => {
      const r = new FakeRecorder(tracks);
      recorders.push(r);
      return r;
    },
    createObjectURL: vi.fn(() => 'blob:http://localhost/recording'),
    revokeObjectURL: vi.fn(),
    saveFile: vi.fn(),
    captureFrame: vi.fn(() => Promise.resolve(new Blob(['png'], { type: 'image/png' }))),
    ...overrides,
  };
  return api;
}

const press = async (name: string | RegExp) => {
  await act(async () => {
    screen.getByRole('button', { name }).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};
const live = () => screen.getByText((_, el) => el?.getAttribute('aria-live') === 'polite');

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue(undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('media helpers', () => {
  it('picks the first recordable type and names files by local time', () => {
    expect(pickRecordingType((t) => t === 'video/webm')).toBe('video/webm');
    expect(pickRecordingType(() => false)).toBeUndefined();
    const d = new Date(2026, 11, 7, 14, 5, 9);
    expect(recordingFileName(d, 'video/webm;codecs=vp9')).toBe(
      'lesson-recording-2026-12-07-1405.webm',
    );
    expect(recordingFileName(d, 'video/mp4')).toBe('lesson-recording-2026-12-07-1405.mp4');
    expect(stillFileName(d)).toBe('camera-still-2026-12-07-140509.png');
  });

  it('describes each failure honestly', () => {
    const err = (name: string) => new DOMException('', name);
    expect(describeMediaError(err('NotAllowedError'), 'screen')).toMatch(
      /not allowed, so nothing is being recorded/,
    );
    expect(describeMediaError(err('NotFoundError'), 'camera')).toMatch(/No camera was found/);
    expect(describeMediaError(err('NotReadableError'), 'camera')).toMatch(/busy/);
    expect(describeMediaError(err('NotAllowedError'), 'microphone')).toMatch(
      /Microphone access was not allowed/,
    );
    expect(describeMediaError(new Error('x'), 'screen')).toBe('Recording could not start.');
  });
});

describe('browserMediaApi', () => {
  it('reports what jsdom cannot do instead of pretending', () => {
    const api = browserMediaApi();
    expect(api.screenRecordingUnsupported()).toEqual(expect.any(String));
    expect(api.cameraUnsupported()).toEqual(expect.any(String));
  });

  it('saves through a download link with the file name, then frees the URL', () => {
    vi.useFakeTimers();
    const create = vi.fn(() => 'blob:http://localhost/file');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this);
    });
    browserMediaApi().saveFile(new Blob(['x']), 'lesson.webm');
    expect(clicked[0]?.download).toBe('lesson.webm');
    expect(clicked[0]?.href).toBe('blob:http://localhost/file');
    vi.advanceTimersByTime(10_000);
    expect(revoke).toHaveBeenCalledWith('blob:http://localhost/file');
    vi.useRealTimers();
  });
});

describe('ScreenRecorderWidget', () => {
  it('records after the browser prompt, stops, plays back, saves and discards; no upload', async () => {
    const media = fakeMedia();
    render(<ScreenRecorderWidget media={media} />);
    expect(screen.getByText(/It is not uploaded/)).toBeInTheDocument();
    await press('Start recording');
    expect(media.getDisplayMedia).toHaveBeenCalledWith({ video: true, audio: true });
    expect(live()).toHaveTextContent('Recording');
    expect(media.recorders[0]?.started).toBe(true);
    await press('Stop recording');
    expect(live()).toHaveTextContent(/Recording stopped after/);
    expect(screen.getByLabelText('Recording playback')).toHaveAttribute(
      'src',
      'blob:http://localhost/recording',
    );
    await press('Save to this device');
    expect(media.saveFile).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/\.webm$/));
    await press('Discard');
    expect(media.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/recording');
    expect(screen.queryByLabelText('Recording playback')).not.toBeInTheDocument();
  });

  it('denied permission is reported and nothing claims to be recording', async () => {
    render(<ScreenRecorderWidget media={fakeMedia({ getDisplayMedia: denied })} />);
    await press('Start recording');
    expect(screen.getByRole('alert')).toHaveTextContent(
      /not allowed, so nothing is being recorded/,
    );
    expect(screen.queryByText(/^Recording \d/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start recording' })).toBeEnabled();
  });

  it('a refused microphone stops the screen capture and says so', async () => {
    const tracks = [fakeTrack('video')];
    const media = fakeMedia({
      getDisplayMedia: () => Promise.resolve(fakeStream(tracks)),
      getUserMedia: denied,
    });
    render(<ScreenRecorderWidget media={media} />);
    await act(async () => {
      screen.getByRole('switch', { name: 'Include microphone' }).click();
      await Promise.resolve();
    });
    await press('Start recording');
    expect(screen.getByRole('alert')).toHaveTextContent(/Microphone access was not allowed/);
    expect(tracks[0]?.stopped).toBe(true);
    expect(media.recorders).toHaveLength(0);
  });

  it('stopping from the browser’s sharing bar ends the recording', async () => {
    const video = fakeTrack('video');
    const media = fakeMedia({ getDisplayMedia: () => Promise.resolve(fakeStream([video])) });
    render(<ScreenRecorderWidget media={media} />);
    await press('Start recording');
    act(() => video.end());
    expect(live()).toHaveTextContent(/Recording stopped/);
    expect(video.stopped).toBe(true);
  });

  it('closing while recording stops the capture and frees the recording', async () => {
    const video = fakeTrack('video');
    const media = fakeMedia({ getDisplayMedia: () => Promise.resolve(fakeStream([video])) });
    const view = render(<ScreenRecorderWidget media={media} />);
    await press('Start recording');
    view.unmount();
    expect(video.stopped).toBe(true);
  });

  it('says plainly when the browser cannot record', async () => {
    const { container } = render(
      <ScreenRecorderWidget
        media={fakeMedia({ screenRecordingUnsupported: () => 'This browser cannot record video.' })}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Not available: This browser cannot record video.',
    );
    expect(screen.queryByRole('button', { name: 'Start recording' })).not.toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('has no axe violations', async () => {
    const { container } = render(<ScreenRecorderWidget media={fakeMedia()} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('DocumentCameraWidget', () => {
  it('starts the camera only on request, freezes, rotates, mirrors, saves a still and stops', async () => {
    const track = fakeTrack('video');
    const media = fakeMedia({ getUserMedia: vi.fn(() => Promise.resolve(fakeStream([track]))) });
    render(<DocumentCameraWidget media={media} />);
    expect(media.getUserMedia).not.toHaveBeenCalled();
    await press('Start camera');
    expect(media.getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: false }));
    const picture = screen.getByLabelText('Document camera picture');
    expect(live()).toHaveTextContent('Camera on');
    await press('Freeze');
    expect(screen.getByRole('button', { name: 'Freeze' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Document camera picture, frozen')).toBe(picture);
    await press('Rotate 90°');
    await press('Mirror');
    expect(picture.style.transform).toBe('rotate(90deg) scaleX(-1)');
    await press('Save still to this device');
    expect(media.captureFrame).toHaveBeenCalledWith(picture, 90, true);
    expect(media.saveFile).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/\.png$/));
    await press('Stop camera');
    expect(track.stopped).toBe(true);
    expect(screen.getByRole('button', { name: 'Start camera' })).toBeInTheDocument();
  });

  it('denied camera access is reported, with no picture', async () => {
    render(<DocumentCameraWidget media={fakeMedia({ getUserMedia: denied })} />);
    await press('Start camera');
    expect(screen.getByRole('alert')).toHaveTextContent(/Camera access was not allowed/);
    expect(screen.queryByLabelText(/Document camera picture/)).not.toBeInTheDocument();
  });

  it('closing the widget turns the camera off, even if permission arrives late', async () => {
    const track = fakeTrack('video');
    let grant: (s: MediaStream) => void = () => undefined;
    const media = fakeMedia({
      getUserMedia: () => new Promise<MediaStream>((resolve) => (grant = resolve)),
    });
    const view = render(<DocumentCameraWidget media={media} />);
    await press('Start camera');
    view.unmount();
    await act(async () => {
      grant(fakeStream([track]));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(track.stopped).toBe(true);
  });

  it('has no axe violations with the camera on', async () => {
    const { container } = render(<DocumentCameraWidget media={fakeMedia()} />);
    await press('Start camera');
    expect(await axeViolations(container)).toEqual([]);
  });
});
