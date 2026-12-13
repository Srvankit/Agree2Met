import type { Page } from '@playwright/test';
import { testDb } from './test-db.js';

interface RecordedApiExchange {
  ts: string;
  method: string;
  url: string;
  requestBody: string | null;
  status: number | null;
  responseBody: string | null;
}

function redactAndTruncate(raw: string | null, maxLen = 600): string | null {
  if (!raw) return raw;
  const cleaned = raw
    .replace(/"password"\s*:\s*"[^"]*"/gi, '"password":"[REDACTED]"')
    .replace(/"accessToken"\s*:\s*"[^"]*"/gi, '"accessToken":"[REDACTED]"')
    .replace(/"refreshToken"\s*:\s*"[^"]*"/gi, '"refreshToken":"[REDACTED]"');
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}...[truncated]` : cleaned;
}

export class SigningDiagnostics {
  private readonly exchanges: RecordedApiExchange[] = [];
  private readonly agreementIds = new Set<string>();
  private readonly attachedPages = new WeakSet<Page>();

  public trackAgreement(agreementId: string) {
    if (agreementId) this.agreementIds.add(agreementId);
  }

  public attach(page: Page) {
    if (this.attachedPages.has(page)) return;
    this.attachedPages.add(page);

    page.on('response', async (response) => {
      const url = response.url();
      if (!url.includes('/api/')) return;
      const req = response.request();
      let reqBody: string | null = null;
      let resBody: string | null = null;
      try {
        reqBody = redactAndTruncate(req.postData() ?? null);
      } catch {
        reqBody = '[unavailable]';
      }
      try {
        const text = await response.text();
        resBody = redactAndTruncate(text);
      } catch {
        resBody = '[unavailable]';
      }
      this.exchanges.push({
        ts: new Date().toISOString(),
        method: req.method(),
        url,
        requestBody: reqBody,
        status: response.status(),
        responseBody: resBody,
      });
      if (this.exchanges.length > 20) {
        this.exchanges.shift();
      }
    });
  }

  public formatFailureReport(err: unknown): Error {
    const baseMsg = err instanceof Error ? err.message : String(err);
    const baseStack = err instanceof Error && err.stack ? err.stack : '';

    const dbStates: Record<string, unknown> = {};
    for (const agId of this.agreementIds) {
      try {
        dbStates[agId] = testDb.inspectSigningState(agId);
      } catch (dbErr: any) {
        dbStates[agId] = { inspectError: dbErr?.message || String(dbErr) };
      }
    }

    const enriched = new Error(
      [
        baseMsg,
        `--- SIGNING DIAGNOSTICS ---`,
        `Recent API exchanges (${this.exchanges.length}):\n${JSON.stringify(this.exchanges, null, 2)}`,
        `DB signature_request & audit_events state:\n${JSON.stringify(dbStates, null, 2)}`,
      ].join('\n\n'),
    );
    if (baseStack) {
      enriched.stack = `${enriched.message}\n\nOriginal stack:\n${baseStack}`;
    }
    return enriched;
  }
}

export async function runWithSigningDiagnostics<T>(
  diag: SigningDiagnostics,
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw diag.formatFailureReport(err);
  }
}
