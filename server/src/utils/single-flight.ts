/**
 * Zero-TTL in-flight request deduplication (single-flight coalescing).
 *
 * When multiple concurrent callers request the exact same expensive read query
 * simultaneously (e.g., dashboard stats or analytics overview under burst load),
 * only one database execution runs and all concurrent callers share the resolved
 * promise. The entry is removed immediately upon settlement, preserving strict
 * read-after-write freshness with zero cache staleness.
 */
const inFlightRequests = new Map<string, Promise<unknown>>();

export async function singleFlight<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }

  const promise = loader().finally(() => {
    if (inFlightRequests.get(key) === promise) {
      inFlightRequests.delete(key);
    }
  });

  inFlightRequests.set(key, promise);
  return promise;
}
