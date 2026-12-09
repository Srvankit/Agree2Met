import { AsyncLocalStorage } from 'node:async_hooks';

interface RequestContextStore {
  requestId?: string;
}

const requestContextStorage = new AsyncLocalStorage<RequestContextStore>();

export function getRequestId(): string | undefined {
  return requestContextStorage.getStore()?.requestId;
}

export function runWithRequestId<T>(requestId: string | undefined, fn: () => T): T {
  return requestContextStorage.run({ requestId }, fn);
}
