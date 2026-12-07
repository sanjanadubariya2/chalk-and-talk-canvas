# Speech features: audio-processing, retention and privacy assessment (AR-T11, ADR-024)

Status: **For product-owner decision.** Until a decision is recorded, the `speech` flag stays off in every environment (ADR-024, MPD §7 gate 6). Author: Lead Architect, 2026-12-07.

This assessment covers the three planned speech features (A1-T13), all built on the browser's Web Speech API (`SpeechRecognition`):

- dictation (speech to text on the board);
- live captions;
- voice commands.

Chalk-and-Talk never receives, stores or forwards audio. The question is what the **browser vendor** does with it.

## 1. Where the audio goes, by browser

Sources were checked on 2026-12-07. Retention is listed only where the vendor publishes it.

| Browser | Default mode (`processLocally` unset or `false`) | On-device mode (`processLocally: true`) |
|---|---|---|
| **Chrome** (desktop) | Audio goes to Google's speech service. Google publishes no retention or training terms specifically for the browser Web Speech API; its Cloud Speech-to-Text terms cover a different product. **Retention: not published.** | Supported from Chrome 139. Language packs ("SODA" models) are downloaded once per language through `SpeechRecognition.install()`. Per the specification, recognition with `processLocally: true` "must be done locally". |
| **Edge** | Microsoft's policy documentation says the Web Speech implementation "uses Azure Cognitive Services, so voice data leaves the machine". **Retention: not published for this path.** Administrators can turn it off with the `SpeechRecognitionEnabled` policy. | Only in Edge Canary and Dev (150 and later). Microsoft states that speech "never leaves the device". Not in stable Edge yet. |
| **Safari** | Apple documents on-device recognition for its native speech framework, but not the data path for web pages. **Unconfirmed: treat as possibly remote.** | No confirmed `processLocally` support. |
| **Firefox** | No speech recognition. | No. |

Sources:

- [MDN: SpeechRecognition.processLocally](https://developer.mozilla.org/docs/Web/API/SpeechRecognition/processLocally)
- [MDN: SpeechRecognition.available()](https://developer.mozilla.org/docs/Web/API/SpeechRecognition/available_static)
- [MDN: SpeechRecognition.install()](https://developer.mozilla.org/docs/Web/API/SpeechRecognition/install_static)
- [Chromium: Intent to Ship, On-device Web Speech API](https://groups.google.com/a/chromium.org/g/blink-dev/c/VNOok2dbmHM)
- [Microsoft Edge: Speech Recognition API](https://learn.microsoft.com/en-us/microsoft-edge/web-platform/speech-recognition-api)
- [Microsoft Edge policy: SpeechRecognitionEnabled](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-browser-policies/speechrecognitionenabled)
- [Chromium discussion: Web Speech API server-side data privacy](https://groups.google.com/a/chromium.org/g/chromium-html5/c/EJl8kE52MyI)
- [Apple Developer Forums: Safari Web Speech data](https://developer.apple.com/forums/thread/690575)

## 2. Why this matters in a classroom

- **Children's voices:** a classroom microphone picks up pupils as well as the teacher. Children's voice data is personal data and, in many places, specially protected. The school, not only the teacher, is usually responsible for where it goes.
- **Unknown retention:** in the default (cloud) mode, neither Google nor Microsoft publishes retention terms for this browser API. The school cannot say how long recordings are kept, or whether they are used for training.
- **Continuous listening:** live captions and "always listening" voice commands keep the microphone open for long periods. That is a much larger exposure than a single dictated sentence.
- **Shared devices:** an interactive flat panel stays in the classroom. Its browser profile may be signed in to a vendor account, which can link recordings to that account.
- **Our own systems:** they add no audio risk. The app sends only the resulting text to our backend, and only when the teacher inserts it on a board, where it is saved like any other board text.

**Legal review:** this is not legal advice. Before speech is enabled in any school, the applicable data-protection rules for the deployment region need review. Examples are GDPR and UK GDPR for children's data, COPPA and FERPA in the United States, and India's DPDP Act 2023.

## 3. Options

| | A. Keep off | B. On-device only (recommended) | C. Cloud allowed with consent |
|---|---|---|---|
| **What ships** | Nothing. The speech UI stays hidden. | Speech works only where the browser reports on-device recognition (`SpeechRecognition.available({ langs, processLocally: true })`). It **never falls back** to cloud mode. | Speech works in any supporting browser. In default mode, audio goes to Google or Microsoft. |
| **Audio leaves the device** | No | **No** (per the specification guarantee) | **Yes**, to the browser vendor, with unknown retention |
| **Where it works today** | Nowhere | Chrome 139 and later on desktop. Edge once on-device mode reaches stable. Other browsers show "Not available on this browser". | Chrome and Edge, possibly Safari |
| **Teacher action** | None | A one-time language-pack download, started by the teacher, showing its size. Each session needs push-to-talk or an explicit "Start captions". | Explicit consent each session, naming the vendor, plus push-to-talk |
| **Remaining risk** | None | The vendor downloads model packs (no audio is sent). Transcripts are text on the board. | Children's audio is processed by a third party under unpublished terms. A legal review is required for each region. |

## 4. Recommendation: option B, with these controls

1. The `speech` flag stays a deployment-level switch, off by default. Turning it on is a recorded decision for each deployment.
2. **Use on-device recognition only:** every `SpeechRecognition` is created with `processLocally = true`. If `available()` does not return `available`, the feature offers a teacher-initiated `install()`, or shows "Not available on this browser". There is no code path with `processLocally = false`; a lint rule and a unit test enforce this.
3. **No always-on listening:**
   - dictation and voice commands are push-to-talk;
   - captions run only while the teacher keeps them on, with a visible "Listening" indicator;
   - captions stop on page hide, lock or sign-out.
4. **Nothing is stored:** no audio is recorded, uploaded or cached by the app. Caption text is not saved. Dictated text becomes board text only when it is inserted.
5. **Disclosure:** the first time speech is used, a notice says that recognition runs on the device and that the browser downloads a language pack from its vendor.
6. **E2E and unit tests:**
   - with the flag off, there is no microphone prompt and no speech UI;
   - with on-device unavailable, the feature shows "Not available" and creates no cloud recognition;
   - captions stop on page hide.

Option C should only be considered after a legal review for each region, and with consent recorded by the school. It is not recommended for v1.

## 5. Decision requested

Choose one:

- **A:** keep speech off for v1.
- **B:** approve on-device-only speech with the controls in §4. Agent 1 then completes A1-T13 against them, and the Architect verifies.
- **C:** approve cloud speech. This needs a legal review first, so it is not recommended.

The decision is recorded in system-architecture.md as an update to ADR-024.
