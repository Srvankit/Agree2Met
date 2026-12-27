// Agree2Met Unified Application Mode Resolver
// Controls demo vs real API mode via a single switch: VITE_APP_MODE=demo|real.
// - demo (local dev default when unset): every service uses the in-browser mock adapter.
// - real (required in production builds): every service uses the backend Express API.
// - VITE_REAL_SERVICES: optional advanced per-service override; logs a console warning when creating mixed mode.

export type AppMode = 'demo' | 'real';

export interface AppModeEnvInput {
  VITE_APP_MODE?: string | undefined;
  VITE_REAL_SERVICES?: string | undefined;
  PROD?: boolean | undefined;
  MODE?: string | undefined;
  NODE_ENV?: string | undefined;
}

export interface AppModeState {
  mode: AppMode;
  isProduction: boolean;
  isMixedMode: boolean;
  overrideServices: string[];
}

let mixedWarningLogged = false;

export function resetMixedModeWarningForTests(): void {
  mixedWarningLogged = false;
}

function readRuntimeEnv(): AppModeEnvInput {
  const viteEnv = (import.meta.env ?? {}) as Record<string, unknown>;
  const nodeEnv =
    typeof process !== 'undefined' && process.env ? process.env : ({} as Record<string, string | undefined>);

  return {
    VITE_APP_MODE:
      (viteEnv['VITE_APP_MODE'] as string | undefined) ?? nodeEnv['VITE_APP_MODE'],
    VITE_REAL_SERVICES:
      (viteEnv['VITE_REAL_SERVICES'] as string | undefined) ?? nodeEnv['VITE_REAL_SERVICES'],
    PROD: viteEnv['PROD'] === true,
    MODE: (viteEnv['MODE'] as string | undefined) ?? nodeEnv['MODE'],
    NODE_ENV: (viteEnv['NODE_ENV'] as string | undefined) ?? nodeEnv['NODE_ENV'],
  };
}

export function isPublicDemoBuild(): boolean {
  return import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true';
}

export function resolveAppModeState(
  envInput: AppModeEnvInput = readRuntimeEnv(),
  warnFn: (message: string) => void = (msg) => console.warn(msg),
): AppModeState {
  if (isPublicDemoBuild()) {
    return {
      mode: 'demo',
      isProduction: false,
      isMixedMode: false,
      overrideServices: [],
    };
  }

  const isProduction =
    Boolean(envInput.PROD) ||
    String(envInput.MODE ?? '').trim().toLowerCase() === 'production' ||
    String(envInput.NODE_ENV ?? '').trim().toLowerCase() === 'production';

  const rawMode = String(envInput.VITE_APP_MODE ?? '').trim().toLowerCase();
  const mode: AppMode = isProduction
    ? 'real'
    : rawMode === 'real'
      ? 'real'
      : 'demo';

  if (isProduction && rawMode === 'demo') {
    warnFn(
      '[serviceMode] Ignoring VITE_APP_MODE=demo in production runtime; enforcing real mode.',
    );
  }

  const rawOverride = String(envInput.VITE_REAL_SERVICES ?? '').trim();
  const overrideServices = rawOverride
    ? rawOverride
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    : [];

  // Mixed mode only exists outside production when VITE_REAL_SERVICES selectively enables services in demo mode
  const isMixedMode = !isProduction && mode === 'demo' && overrideServices.length > 0;
  if (isMixedMode && warnFn === defaultWarnOnce) {
    defaultWarnOnce(
      `[serviceMode] Mixed mode active via VITE_REAL_SERVICES="${overrideServices.join(',')}". Use VITE_APP_MODE=real for full backend connectivity.`,
    );
  } else if (isMixedMode && warnFn !== defaultWarnOnce) {
    warnFn(
      `[serviceMode] Mixed mode active via VITE_REAL_SERVICES="${overrideServices.join(',')}". Use VITE_APP_MODE=real for full backend connectivity.`,
    );
  }

  return {
    mode,
    isProduction,
    isMixedMode,
    overrideServices,
  };
}

function defaultWarnOnce(message: string): void {
  if (mixedWarningLogged) return;
  mixedWarningLogged = true;
  console.warn(message);
}

export function getAppMode(): AppMode {
  if (isPublicDemoBuild()) {
    return 'demo';
  }
  if (import.meta.env.PROD && import.meta.env.VITE_APP_MODE === 'real') {
    return 'real';
  }
  return resolveAppModeState(readRuntimeEnv(), defaultWarnOnce).mode;
}

export function isRealMode(): boolean {
  if (isPublicDemoBuild()) {
    return false;
  }
  if (import.meta.env.PROD && import.meta.env.VITE_APP_MODE === 'real') {
    return true;
  }
  return getAppMode() === 'real';
}

export function isServiceReal(serviceName: string): boolean {
  if (isPublicDemoBuild()) {
    return false;
  }
  if (import.meta.env.PROD && import.meta.env.VITE_APP_MODE === 'real') {
    return true;
  }
  const state = resolveAppModeState(readRuntimeEnv(), defaultWarnOnce);
  if (state.mode === 'real') {
    return true;
  }
  if (state.isMixedMode) {
    return state.overrideServices.includes(serviceName.toLowerCase());
  }
  return false;
}

export function isFullDemoMode(): boolean {
  if (isPublicDemoBuild()) {
    return true;
  }
  if (import.meta.env.PROD && import.meta.env.VITE_APP_MODE === 'real') {
    return false;
  }
  const state = resolveAppModeState(readRuntimeEnv(), defaultWarnOnce);
  return state.mode === 'demo' && !state.isMixedMode;
}
