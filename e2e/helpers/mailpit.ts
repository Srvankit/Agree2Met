import fs from 'node:fs';
import path from 'node:path';
import { testDb } from './test-db.js';

export const MAILPIT_API = 'http://127.0.0.1:8025/api/v1';

export interface WaitForMailpitContext {
  description?: string;
  agreementId?: string;
  recipientEmail?: string;
}

export async function clearMailpit() {
  await fetch(`${MAILPIT_API}/messages`, { method: 'DELETE' }).catch(() => {});
}

function readWorkerLogTail(maxLines = 40): string {
  const logPath = path.resolve(process.cwd(), 'e2e/artifacts/worker.log');
  if (!fs.existsSync(logPath)) {
    return '(e2e/artifacts/worker.log not found)';
  }
  const lines = fs.readFileSync(logPath, 'utf8').split(/\r?\n/).filter(Boolean);
  return lines.slice(-maxLines).join('\n') || '(worker.log is empty)';
}

export async function waitForMailpitMessage(
  predicate: (msg: any, detail: any) => boolean,
  timeoutMs = 25_000,
  context?: WaitForMailpitContext,
): Promise<{ meta: any; detail: any }> {
  const deadline = Date.now() + timeoutMs;
  let lastMessages: Array<Record<string, any>> = [];
  while (Date.now() < deadline) {
    const listRes = await fetch(`${MAILPIT_API}/messages`);
    if (listRes.ok) {
      const json: any = await listRes.json();
      lastMessages = json.messages || [];
      for (const m of lastMessages) {
        const detRes = await fetch(`${MAILPIT_API}/message/${m.ID}`);
        if (detRes.ok) {
          const detail: any = await detRes.json();
          if (predicate(m, detail)) {
            return { meta: m, detail };
          }
        }
      }
    }
    // eslint-disable-next-line no-restricted-syntax
    await new Promise((r) => setTimeout(r, 400));
  }

  let inboxSummary: any[] = [];
  try {
    const finalRes = await fetch(`${MAILPIT_API}/messages`);
    if (finalRes.ok) {
      const finalJson: any = await finalRes.json();
      lastMessages = finalJson.messages || [];
    }
    inboxSummary = lastMessages.map((m: any) => ({
      id: m.ID,
      to: (m.To || []).map((t: any) => t.Address),
      subject: m.Subject,
      created: m.Created,
    }));
  } catch (err: any) {
    inboxSummary = [{ fetchError: err?.message || String(err) }];
  }

  let dbState: unknown;
  try {
    dbState = testDb.inspectMailState({
      agreementId: context?.agreementId,
      recipientEmail: context?.recipientEmail,
    });
  } catch (err: any) {
    dbState = { inspectError: err?.message || String(err) };
  }

  const workerTail = readWorkerLogTail(40);
  const criteriaText = context?.description
    ? `${context.description} | predicate=${predicate.toString()}`
    : predicate.toString();

  throw new Error(
    [
      `Timed out waiting ${timeoutMs}ms for matching Mailpit email.`,
      `Expected criteria: ${criteriaText}`,
      `Mailpit inbox (${inboxSummary.length} messages): ${JSON.stringify(inboxSummary, null, 2)}`,
      `DB & Queue state: ${JSON.stringify(dbState, null, 2)}`,
      `Worker log tail:\n${workerTail}`,
    ].join('\n\n'),
  );
}
