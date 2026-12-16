import { assertIsolatedTestEnvironment } from './test-guard.js';
import type { Clock } from '../src/services/notification.service.js';
import type { AIProvider } from '../src/services/ai/provider.js';

const defaultSystemClock: Clock = {
  now: () => new Date(),
};

function requireIsolatedTestEnv(op: string) {
  assertIsolatedTestEnvironment(op, process.env);
}

/**
 * Sets an injected deterministic clock on a service instance ONLY in isolated test runs.
 * Production builds exclude this file and omit all clock setter methods from service classes.
 */
export function setServiceClock(service: object, clock: Clock): void {
  requireIsolatedTestEnv('setServiceClock');
  Reflect.set(service, 'clock', clock);
}

export function resetServiceClock(service: object): void {
  requireIsolatedTestEnv('resetServiceClock');
  Reflect.set(service, 'clock', defaultSystemClock);
}

export function setAiProviderOverride(aiServiceInstance: object, provider: AIProvider | null): void {
  requireIsolatedTestEnv('setAiProviderOverride');
  Reflect.set(aiServiceInstance, 'providerOverride', provider);
}

export function setAiRetryDelayOverride(aiServiceInstance: object, ms: number): void {
  requireIsolatedTestEnv('setAiRetryDelayOverride');
  Reflect.set(aiServiceInstance, 'retryDelayMs', ms);
}

export function resetAiCircuitBreaker(aiServiceInstance: object): void {
  requireIsolatedTestEnv('resetAiCircuitBreaker');
  Reflect.set(aiServiceInstance, 'consecutiveFailures', 0);
  Reflect.set(aiServiceInstance, 'circuitOpenUntilMs', 0);
}

export function clearAiRateLimitCache(aiServiceInstance: object): void {
  requireIsolatedTestEnv('clearAiRateLimitCache');
  const cache = Reflect.get(aiServiceInstance, 'memoryHourlyCounters');
  if (cache && typeof cache.clear === 'function') {
    cache.clear();
  }
}
