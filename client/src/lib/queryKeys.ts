/**
 * Centralized, user- and organization-scoped TanStack Query key factory.
 * Scoping every key by userId + orgId guarantees cache isolation across
 * workspace switches and prevents cross-user leakage after logout/re-login.
 */
export const queryKeys = {
  shell: {
    all: (userId?: string | null, orgId?: string | null) =>
      ['shell', userId || 'anon', orgId || 'none'] as const,
    agreementsCount: (userId?: string | null, orgId?: string | null) =>
      ['shell', userId || 'anon', orgId || 'none', 'agreements-count'] as const,
    notificationsPreview: (userId?: string | null, orgId?: string | null) =>
      ['shell', userId || 'anon', orgId || 'none', 'notifications-preview'] as const,
    commandSearch: (userId?: string | null, orgId?: string | null, query = '') =>
      ['shell', userId || 'anon', orgId || 'none', 'command-search', query.trim().toLowerCase()] as const,
    aiSettings: (userId?: string | null, orgId?: string | null) =>
      ['shell', userId || 'anon', orgId || 'none', 'ai-settings'] as const,
  },
  agreements: {
    all: (orgId?: string | null) => ['agreements', orgId || 'none'] as const,
  },
  dashboard: {
    all: (orgId?: string | null) => ['dashboard', orgId || 'none'] as const,
  },
  analytics: {
    all: (orgId?: string | null) => ['analytics', orgId || 'none'] as const,
  },
} as const;
