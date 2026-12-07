# Screen recording and document camera (A4-T9, part 2)

Status: **Components built and tested; not mounted by the shell yet** (CR-A4-5). Owner: Agent 4.

There are two widgets in `src/media/`. Both use browser APIs only and keep everything on the device. Neither is persisted.

## Rules

- **Explicit permission only.** Nothing starts on open. Capture begins only when the teacher presses Start, and the browser shows its own prompt (`getDisplayMedia` or `getUserMedia`).
- **No fake success.** A refusal, a missing device or a busy device is reported in plain words in a `role="alert"` message (`describeMediaError`). The widget stays in its "not started" state, and nothing claims to be recording or showing a camera. If the browser or connection can't do it (no API, no `MediaRecorder`, not a secure context), the widget says "Not available: …" and shows no Start button.
- **No upload.** Recordings and stills are never sent anywhere. They are saved only when the teacher presses "Save to this device", which uses the browser's download.
- **Cleanup:**
  - Closing the widget stops every track and frees the recording's `blob:` URL.
  - If permission arrives after the widget has closed, the stream is stopped at once.
  - Stopping from the browser's own "Stop sharing" bar ends the recording.
- **URLs:** the only URLs used are `blob:` URLs that the widget creates from its own recording. No URL is ever taken from document data.

## Screen recording (`ScreenRecorderWidget`)

- **Starting:** Start recording asks the browser what to share. The tab or system audio is included if the browser offers it. "Include microphone" also asks for the microphone. If the microphone is refused, the screen capture is stopped and the reason is given.
- **While recording:** a red dot and elapsed time are shown, plus Stop recording. The live region speaks when recording starts and stops.
- **Format:** the first type the browser supports, from `video/webm` with VP9 or VP8 and Opus, through plain WebM, to MP4.
- **Afterwards:**
  - Playback in a `<video controls>`, with the duration and size.
  - "Save to this device" downloads `lesson-recording-YYYY-MM-DD-HHMM.webm`.
  - "Discard" frees the recording.
- The recording is held in memory, so very long recordings use a lot of memory. The size is shown.

## Document camera (`DocumentCameraWidget`)

- **Starting:** Start camera asks for the camera, video only. Once permission is granted and there is more than one camera, a Camera list appears, with labels from the browser.
- **Controls:**
  - Freeze, a toggle with `aria-pressed`.
  - Rotate 90°.
  - Mirror, a toggle.
  - "Save still to this device" saves a PNG of the current frame, rotated and mirrored as shown.
  - Stop camera.
- The picture has a text name ("Document camera picture, frozen").

## Not done yet

- **Placing a still on the board** needs the asset upload path (A3-T4) and an image element insert, both started by the teacher. That belongs with the shell's image insert (A1), so the still would go through the same upload and `resolveAsset` path as any image. Until then, "Save still to this device" is the honest version.
- **Mounting:** in A1-T6 tool windows (CR-A4-5). The shell's `live-lesson` entries `record` and `doccam` (owner A4-T9) should link to `teaching-tools/screen-recording` and `teaching-tools/document-camera`. The shell's `screen-capture` and `media-file` entries also name A4-T9 but are not in the A4-T9 scope, so they need assigning.
- **Permissions policy:** the shell must not block `display-capture`, `camera` or `microphone` for its own origin. Agent 1 should check this when mounting.
