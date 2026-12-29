/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_MODE?: string;
  readonly VITE_PUBLIC_DEMO_BUILD?: string;
  readonly VITE_REAL_SERVICES?: string;
  readonly VITE_ALLOW_DOCKER_HOST?: string;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_API_URL?: string;
  readonly VITE_BETA_V2?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
