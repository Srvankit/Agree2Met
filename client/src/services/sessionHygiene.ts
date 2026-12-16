// Agree2Met Session Hygiene
// Ensures real-API mode never reads, honours, or leaks demo localStorage keys or mock identities.

export const DEMO_KEY_PREFIXES = [
  'agree2met-demo',
  'agree2met_mock',
  'agree2met-mock',
] as const;

export const WIZARD_DRAFT_PREFIX = 'agree2met-wizard';

export interface EmptyWorkspaceData {
  _version: number;
  agreements: any[];
  notifications: any[];
  team: any[];
  categories: any[];
  conversations: any[];
  preferences: Record<string, any>;
  org: string;
  orgName: string;
  profile: null;
  organization: Record<string, string>;
  demoRole: string;
}

export function createEmptyRealWorkspace(): EmptyWorkspaceData {
  return {
    _version: 0,
    agreements: [],
    notifications: [],
    team: [],
    categories: [],
    conversations: [],
    preferences: {},
    org: '',
    orgName: '',
    profile: null,
    organization: {},
    demoRole: '',
  };
}

export function isDemoStorageKey(key: string): boolean {
  const normalized = key.trim().toLowerCase();
  return DEMO_KEY_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

export function clearDemoStorage(): string[] {
  if (typeof localStorage === 'undefined') {
    return [];
  }

  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key && isDemoStorageKey(key)) {
      keysToRemove.push(key);
    }
  }

  for (const key of keysToRemove) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage access errors in restricted frames
    }
  }

  return keysToRemove;
}

export function clearWizardDraftStorage(): string[] {
  if (typeof localStorage === 'undefined') {
    return [];
  }

  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key && key.trim().toLowerCase().startsWith(WIZARD_DRAFT_PREFIX)) {
      keysToRemove.push(key);
    }
  }

  for (const key of keysToRemove) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage access errors in restricted frames
    }
  }

  return keysToRemove;
}
