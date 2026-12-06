export const MAILPIT_API = 'http://127.0.0.1:8025/api/v1';

export async function clearMailpit() {
  await fetch(`${MAILPIT_API}/messages`, { method: 'DELETE' }).catch(() => {});
}

export async function waitForMailpitMessage(
  predicate: (msg: any, detail: any) => boolean,
  timeoutMs = 25_000,
): Promise<{ meta: any; detail: any }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const listRes = await fetch(`${MAILPIT_API}/messages`);
    if (listRes.ok) {
      const json: any = await listRes.json();
      for (const m of json.messages || []) {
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
  throw new Error('Timed out waiting for matching Mailpit email');
}
