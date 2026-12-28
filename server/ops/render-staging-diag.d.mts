import type { Server } from 'node:http';

export const APPROVED_BREVO_API_URL: string;
export const SERVICE_NAME: string;
export const SERVICE_MODE: string;

export function verifyOpsToken(
  authHeader: string | undefined,
  configuredToken: string | undefined,
): { ok: true } | { ok: false; reason: 'not_configured' | 'unauthorized' };

export function classifySafeErrorReason(err: unknown): string;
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
  close?: () => Promise<void>;
}

export function createDiagServer(
  rawEnv?: Record<string, string | undefined>,
  deps?: DiagDependencies,
): { server: Server; deps: DiagDependencies };
