// TEST AND DEV-GALLERY ONLY (CR-A6-2(b)). Recorded contract fixtures, not AI.
// Exposed as `@cat/ai-assistant/demo-fixtures`, never from the main entry point. Application
// builds must not import it; the dev-only gallery route that may use it is excluded from
// production bundles by the shell (Agent 1).
export { createDemoAiClient, DEMO_NOTICE, type DemoAiClientOptions } from './demo-client';
