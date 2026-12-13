export interface ViteModeContext {
  command?: string | undefined;
  mode?: string | undefined;
  nodeEnv?: string | undefined;
  allowDockerHostEnv?: string | undefined;
}

export function isProductionBuildContext(ctx: ViteModeContext): boolean {
  return ctx.command === 'build' || ctx.mode === 'production' || ctx.nodeEnv === 'production';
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
