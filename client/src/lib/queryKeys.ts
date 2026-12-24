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
      ['dashboard', userId || 'anon', orgId || 'none', 'stats'] as const,
    notificationsPreview: (userId?: string | null, orgId?: string | null) =>
      ['shell', userId || 'anon', orgId || 'none', 'notifications-preview'] as const,
    commandSearch: (userId?: string | null, orgId?: string | null, query = '') =>
      ['shell', userId || 'anon', orgId || 'none', 'command-search', query.trim().toLowerCase()] as const,
    aiSettings: (userId?: string | null, orgId?: string | null) =>
      ['shell', userId || 'anon', orgId || 'none', 'ai-settings'] as const,
  },
  agreements: {
    all: (orgId?: string | null) => ['agreements', orgId || 'none'] as const,
    list: (
      userId?: string | null,
      orgId?: string | null,
      params: Record<string, unknown> = {},
    ) => ['agreements', orgId || 'none', userId || 'anon', 'list', params] as const,
    detail: (userId?: string | null, orgId?: string | null, agreementId = '') =>
      ['agreements', orgId || 'none', userId || 'anon', 'detail', agreementId] as const,
    attachments: (userId?: string | null, orgId?: string | null, agreementId = '') =>
      ['agreements', orgId || 'none', userId || 'anon', 'attachments', agreementId] as const,
    versions: (userId?: string | null, orgId?: string | null, agreementId = '') =>
      ['agreements', orgId || 'none', userId || 'anon', 'versions', agreementId] as const,
    integrity: (userId?: string | null, orgId?: string | null, agreementId = '') =>
      ['agreements', orgId || 'none', userId || 'anon', 'integrity', agreementId] as const,
    categories: (orgId?: string | null) => ['agreements', orgId || 'none', 'categories'] as const,
  },
  documents: {
    all: (orgId?: string | null) => ['documents', orgId || 'none'] as const,
    library: (
      userId?: string | null,
      orgId?: string | null,
      params: Record<string, unknown> = {},
    ) => ['documents', orgId || 'none', userId || 'anon', 'library', params] as const,
    storageUsage: (userId?: string | null, orgId?: string | null) =>
      ['documents', orgId || 'none', userId || 'anon', 'storage-usage'] as const,
  },
  templates: {
    all: (userId?: string | null, orgId?: string | null) =>
      ['templates', userId || 'anon', orgId || 'none'] as const,
    categories: (userId?: string | null, orgId?: string | null) =>
      ['templates', userId || 'anon', orgId || 'none', 'categories'] as const,
    clauses: (userId?: string | null, orgId?: string | null, categoryId = '') =>
      ['templates', userId || 'anon', orgId || 'none', 'clauses', categoryId] as const,
  },
  dashboard: {
    all: (userId?: string | null, orgId?: string | null) =>
      ['dashboard', userId || 'anon', orgId || 'none'] as const,
    stats: (userId?: string | null, orgId?: string | null) =>
      ['dashboard', userId || 'anon', orgId || 'none', 'stats'] as const,
    deadlines: (userId?: string | null, orgId?: string | null, days = 30) =>
      ['dashboard', userId || 'anon', orgId || 'none', 'deadlines', days] as const,
    recent: (userId?: string | null, orgId?: string | null, limit = 6) =>
      ['dashboard', userId || 'anon', orgId || 'none', 'recent', limit] as const,
    activity: (userId?: string | null, orgId?: string | null, limit = 8) =>
      ['dashboard', userId || 'anon', orgId || 'none', 'activity', limit] as const,
  },
  analytics: {
    all: (userId?: string | null, orgId?: string | null) =>
      ['analytics', userId || 'anon', orgId || 'none'] as const,
    overview: (
      userId?: string | null,
      orgId?: string | null,
      params: { from?: string; to?: string; granularity?: string; timezone?: string } = {},
    ) =>
      [
        'analytics',
        userId || 'anon',
        orgId || 'none',
        'overview',
        params.granularity || 'month',
        params.from || 'default',
        params.to || 'now',
        params.timezone || 'UTC',
      ] as const,
  },
  ai: {
    all: (userId?: string | null, orgId?: string | null) =>
      ['ai', userId || 'anon', orgId || 'none'] as const,
    settings: (userId?: string | null, orgId?: string | null) =>
      ['ai', userId || 'anon', orgId || 'none', 'settings'] as const,
    conversations: (userId?: string | null, orgId?: string | null) =>
      ['ai', userId || 'anon', orgId || 'none', 'conversations'] as const,
    conversation: (userId?: string | null, orgId?: string | null, convId = '') =>
      ['ai', userId || 'anon', orgId || 'none', 'conversation', convId] as const,
  },
  deadlines: {
    all: (userId?: string | null, orgId?: string | null) =>
      ['deadlines', userId || 'anon', orgId || 'none'] as const,
    reminders: (userId?: string | null, orgId?: string | null, range = 'all') =>
      ['deadlines', userId || 'anon', orgId || 'none', 'reminders', range] as const,
  },
  notifications: {
    all: (userId?: string | null, orgId?: string | null) =>
      ['notifications', userId || 'anon', orgId || 'none'] as const,
    list: (userId?: string | null, orgId?: string | null, filter = 'all') =>
      ['notifications', userId || 'anon', orgId || 'none', 'list', filter] as const,
    preferences: (userId?: string | null, orgId?: string | null) =>
      ['notifications', userId || 'anon', orgId || 'none', 'preferences'] as const,
  },
  team: {
    all: (userId?: string | null, orgId?: string | null) =>
      ['team', userId || 'anon', orgId || 'none'] as const,
    members: (userId?: string | null, orgId?: string | null) =>
      ['team', userId || 'anon', orgId || 'none', 'members'] as const,
  },
  account: {
    all: (userId?: string | null) => ['account', userId || 'anon'] as const,
    profile: (userId?: string | null) => ['account', userId || 'anon', 'profile'] as const,
    sessions: (userId?: string | null) => ['account', userId || 'anon', 'sessions'] as const,
  },
} as const;
