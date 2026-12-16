export interface ViteModeContext {
  command?: string | undefined;
  mode?: string | undefined;
  nodeEnv?: string | undefined;
  allowDockerHostEnv?: string | undefined;
  appModeEnv?: string | undefined;
}

export function isProductionBuildContext(ctx: ViteModeContext): boolean {
  return ctx.command === 'build' || ctx.mode === 'production' || ctx.nodeEnv === 'production';
}

export function resolveProductionAppModeGuard(ctx: ViteModeContext): 'demo' | 'real' {
  const normalized = (ctx.appModeEnv ?? '').trim().toLowerCase();
  if (isProductionBuildContext(ctx)) {
    if (normalized === 'demo') {
      throw new Error(
        '[vite-security] Production builds must use real mode (VITE_APP_MODE=demo is forbidden in production).',
      );
    }
    if (normalized && normalized !== 'real') {
      throw new Error(
        `[vite-security] Invalid VITE_APP_MODE="${ctx.appModeEnv}" for production build (expected "real").`,
      );
    }
    return 'real';
  }
  return normalized === 'real' ? 'real' : 'demo';
}

export function resolveDockerHostOptions(ctx: ViteModeContext): { allowedHosts?: string[] } {
  if (isProductionBuildContext(ctx)) {
    return {};
  }
  if (ctx.allowDockerHostEnv === 'true') {
    return { allowedHosts: ['localhost', '127.0.0.1', 'host.docker.internal'] };
  }
  return {};
}
