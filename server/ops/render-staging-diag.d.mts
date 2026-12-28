import type { Server } from 'node:http';

export const APPROVED_BREVO_API_URL: string;
export const APPROVED_TIGRIS_ENDPOINT: string;
export const SERVICE_NAME: string;
export const SERVICE_MODE: string;

export function verifyOpsToken(
  authHeader: string | undefined,
  configuredToken: string | undefined,
): { ok: true } | { ok: false; reason: 'not_configured' | 'unauthorized' };

export function classifySafeErrorReason(err: unknown): string;
export function classifyS3ProbeError(err: unknown): {
  status: 'configuration_absent' | 'restricted_permission_denied' | 'not_implemented' | 'unexpected_error';
  http: number | null;
  reason?: string;
};
export function isApprovedTigrisEndpoint(rawUrl: string): boolean;
export function evaluateObjectStorageConfig(rawEnv?: Record<string, string | undefined>): Record<string, unknown>;
export function appendBoundedPoolParams(rawUrl: string): string;

export function evaluateBrevoConfigStatus(rawEnv?: Record<string, string | undefined>): {
  provider: 'brevo';
  checkMode: 'config_only';
  status: 'not_yet_configured' | 'invalid_config' | 'configured_not_probed';
  connectivityVerified: false;
};

export interface DiagDependencies {
  checkDatabase: (timeoutMs?: number) => Promise<Record<string, unknown>>;
  checkRedis: (timeoutMs?: number) => Promise<Record<string, unknown>>;
  checkStorage?: (timeoutMs?: number) => Promise<Record<string, unknown>>;
  close?: () => Promise<void>;
}

export function createDiagServer(
  rawEnv?: Record<string, string | undefined>,
  deps?: DiagDependencies,
): { server: Server; deps: DiagDependencies };
