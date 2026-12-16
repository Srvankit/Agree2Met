import { describe, it, expect, vi, afterEach } from 'vitest';
import * as envModule from '../../src/config/env.js';
import { PdfGenerationService } from '../../src/workers/pdf.worker.js';

describe('PDF Worker Production Sandbox & Seccomp Guardrails (12A.2)', () => {
  const origNodeEnv = envModule.env.NODE_ENV;
  const origAllowNoSandbox = envModule.env.PDF_ALLOW_NO_SANDBOX;
  const origAllowInProd = envModule.env.PDF_ALLOW_NO_SANDBOX_IN_PROD;

  afterEach(() => {
    vi.restoreAllMocks();
    (envModule.env as any).NODE_ENV = origNodeEnv;
    (envModule.env as any).PDF_ALLOW_NO_SANDBOX = origAllowNoSandbox;
    (envModule.env as any).PDF_ALLOW_NO_SANDBOX_IN_PROD = origAllowInProd;
  });

  it('launches Chromium with sandbox and Zygote enabled (no --no-sandbox or --no-zygote) in default production mode', async () => {
    (envModule.env as any).NODE_ENV = 'production';
    (envModule.env as any).PDF_ALLOW_NO_SANDBOX = false;
    (envModule.env as any).PDF_ALLOW_NO_SANDBOX_IN_PROD = false;

    const svc = new PdfGenerationService();
    let capturedArgs: string[] = [];
    const launchSpy = vi
      .spyOn(svc as any, 'getSharedBrowser')
      .mockImplementation(async (...args: unknown[]) => {
        capturedArgs = (args[0] as string[]) ?? [];
        throw new Error('STOP_AFTER_ARG_CAPTURE');
      });

    await expect(
      svc.renderHtmlToPdf('<p>Agreement</p>', { referenceNumber: 'REF-1', versionNumber: 1, contentHash: 'abc' }),
    ).rejects.toThrow('STOP_AFTER_ARG_CAPTURE');

    expect(launchSpy).toHaveBeenCalledTimes(1);
    expect(capturedArgs).not.toContain('--no-sandbox');
    expect(capturedArgs).not.toContain('--no-zygote');
  });

  it('refuses PDF_ALLOW_NO_SANDBOX=true in production unless PDF_ALLOW_NO_SANDBOX_IN_PROD=true is explicitly set', async () => {
    (envModule.env as any).NODE_ENV = 'production';
    (envModule.env as any).PDF_ALLOW_NO_SANDBOX = true;
    (envModule.env as any).PDF_ALLOW_NO_SANDBOX_IN_PROD = false;

    const svc = new PdfGenerationService();
    await expect(
      svc.renderHtmlToPdf('<p>Agreement</p>', { referenceNumber: 'REF-1', versionNumber: 1, contentHash: 'abc' }),
    ).rejects.toThrow(/CRITICAL SECURITY VIOLATION.*PDF_ALLOW_NO_SANDBOX_IN_PROD=true/);
  });
});
