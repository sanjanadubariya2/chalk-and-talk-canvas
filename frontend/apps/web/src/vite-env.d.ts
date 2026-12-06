/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'true' includes the development-only /dev/ui gallery in a build (design review exports only). */
  readonly VITE_UI_GALLERY?: string;
}
