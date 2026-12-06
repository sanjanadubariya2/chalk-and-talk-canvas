/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'true' includes the development-only /dev/ui gallery in a build (design review exports only). */
  readonly VITE_UI_GALLERY?: string;
  /** 'true' turns on the speech flag. Keep it off until the AR-T11 assessment is approved (ADR-024). */
  readonly VITE_FEATURE_SPEECH?: string;
  /** 'true' turns on the teachingTools flag once the teaching tools are integrated. */
  readonly VITE_FEATURE_TEACHING_TOOLS?: string;
}
