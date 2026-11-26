/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "clerk" (default) or "dev" – the dev identity provider is compiled out of production builds. */
  readonly VITE_AUTH_MODE?: string;
  /** Base URL of the API; empty means same origin (reverse proxy or Vite dev proxy). */
  readonly VITE_API_URL?: string;
  readonly VITE_CLERK_PUBLISHABLE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
