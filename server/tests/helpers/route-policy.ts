import type { Express } from 'express';
import type { Role } from '../../src/constants/permissions.js';

export type AccessKind = 'PUBLIC' | 'DEV_ONLY' | 'PUBLIC_TOKEN' | 'USER_ONLY' | 'ORG_MEMBER' | 'ORG_PARAM';

export interface RoutePolicy {
  access: AccessKind;
  /** Minimum roles allowed (when access is ORG_MEMBER or ORG_PARAM). */
  allowedRoles?: Role[];
  /** True when a MEMBER non-creator must be denied (403) even within the same org. */
  memberRequiresOwnership?: boolean;
  /** Resource group tag for reporting. */
  domain: string;
}

export interface DiscoveredRoute {
  method: string;
  path: string;
  key: string;
}

function cleanMountPrefix(regexp: RegExp): string {
  const src = regexp.source;
  if (src === '^\\/?$' || src === '^\\/?(?=\\/|$)') {
    return '';
  }
  const cleaned = src
    .replace(/^\^/, '')
    .replace(/\\\/\?\(\?=\\\/\|\$\)$/, '')
    .replace(/\(\?=\\\/\|\$\)$/, '')
    .replace(/\\\//g, '/')
    .replace(/\$$/, '');
  return cleaned === '/' ? '' : cleaned;
}

function normalizePath(prefix: string, routePath: string): string {
  const combined = `${prefix}${routePath === '/' ? '' : routePath}` || '/';
  const normalized = combined.replace(/\/+/g, '/');
  if (normalized.length > 1 && normalized.endsWith('/')) {
    return normalized.slice(0, -1);
  }
  return normalized;
}

/**
 * Introspects Express 4's mounted router tree and extracts every registered (METHOD, path).
 */
export function extractExpressRoutes(expressApp: Express): DiscoveredRoute[] {
  const discovered = new Map<string, DiscoveredRoute>();

  function walkStack(stack: any[], prefix: string) {
    for (const layer of stack || []) {
      if (layer.route && layer.route.path) {
        const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
        const methods = Object.keys(layer.route.methods || {}).filter((m) => layer.route.methods[m]);
        for (const p of paths) {
          const fullPath = normalizePath(prefix, String(p));
          for (const method of methods) {
            const upper = method.toUpperCase();
            if (upper === 'HEAD' || upper === 'OPTIONS') continue;
            const key = `${upper} ${fullPath}`;
            discovered.set(key, { method: upper, path: fullPath, key });
          }
        }
      } else if (layer.name === 'router' && layer.handle?.stack) {
        const subPrefix = layer.regexp ? cleanMountPrefix(layer.regexp) : '';
        walkStack(layer.handle.stack, normalizePath(prefix, subPrefix));
      }
    }
  }

  const rootStack = (expressApp as any)._router?.stack ?? [];
  walkStack(rootStack, '');
  return Array.from(discovered.values()).sort((a, b) => a.key.localeCompare(b.key));
}

const ALL_ORG_ROLES: Role[] = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'];
const WRITER_ROLES: Role[] = ['OWNER', 'ADMIN', 'MEMBER'];
const ADMIN_ROLES: Role[] = ['OWNER', 'ADMIN'];

const categoryPolicies: Record<string, RoutePolicy> = {
  '': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'categories' },
};

function buildCategoryEntries(mountBase: string): Record<string, RoutePolicy> {
  return {
    [`GET ${mountBase}`]: categoryPolicies[''],
    [`POST ${mountBase}`]: { access: 'ORG_MEMBER', allowedRoles: ADMIN_ROLES, domain: 'categories' },
    [`PUT ${mountBase}/:id`]: { access: 'ORG_MEMBER', allowedRoles: ADMIN_ROLES, domain: 'categories' },
    [`DELETE ${mountBase}/:id`]: { access: 'ORG_MEMBER', allowedRoles: ADMIN_ROLES, domain: 'categories' },
    [`GET ${mountBase}/:id/template-clauses`]: {
      access: 'ORG_MEMBER',
      allowedRoles: ALL_ORG_ROLES,
      domain: 'categories',
    },
    [`POST ${mountBase}/:id/template-clauses`]: {
      access: 'ORG_MEMBER',
      allowedRoles: ADMIN_ROLES,
      domain: 'categories',
    },
  };
}

/**
 * Exhaustive route-level authorization policy table.
 * Every route mounted on `app` MUST have an explicit entry here; unregistered routes fail CI.
 */
export const ROUTE_POLICY_TABLE: Record<string, RoutePolicy> = {
  // Public Health & Non-Production Dev
  'GET /api/v1/health': { access: 'PUBLIC', domain: 'health' },
  'GET /api/v1/health/live': { access: 'PUBLIC', domain: 'health' },
  'GET /api/v1/health/ready': { access: 'PUBLIC', domain: 'health' },
  'GET /health': { access: 'PUBLIC', domain: 'health' },
  'GET /health/live': { access: 'PUBLIC', domain: 'health' },
  'GET /health/ready': { access: 'PUBLIC', domain: 'health' },
  // Note: /api/v1/dev/test-email is dynamically delegated from test-support/ only when NODE_ENV=test (covered by dev-routes & prod-isolation tests)

  // Public Authentication
  'GET /api/v1/auth/registration-config': { access: 'PUBLIC', domain: 'auth' },
  'GET /api/v1/auth/registration-mode': { access: 'PUBLIC', domain: 'auth' },
  'POST /api/v1/auth/register': { access: 'PUBLIC', domain: 'auth' },
  'POST /api/v1/auth/login': { access: 'PUBLIC', domain: 'auth' },
  'POST /api/v1/auth/refresh-token': { access: 'PUBLIC', domain: 'auth' },
  'POST /api/v1/auth/verify-email': { access: 'PUBLIC', domain: 'auth' },
  'POST /api/v1/auth/resend-verification': { access: 'PUBLIC', domain: 'auth' },
  'POST /api/v1/auth/forgot-password': { access: 'PUBLIC', domain: 'auth' },
  'POST /api/v1/auth/reset-password': { access: 'PUBLIC', domain: 'auth' },

  // Authenticated User-Scoped Auth Endpoints
  'POST /api/v1/auth/logout': { access: 'USER_ONLY', domain: 'auth' },
  'GET /api/v1/auth/me': { access: 'USER_ONLY', domain: 'auth' },
  'GET /api/v1/auth/sessions': { access: 'USER_ONLY', domain: 'auth' },
  'DELETE /api/v1/auth/sessions/:id': { access: 'USER_ONLY', domain: 'auth' },

  // Authenticated User Profile & Account
  'GET /api/v1/users/profile': { access: 'USER_ONLY', domain: 'users' },
  'PUT /api/v1/users/profile': { access: 'USER_ONLY', domain: 'users' },
  'POST /api/v1/users/avatar': { access: 'USER_ONLY', domain: 'users' },
  'PUT /api/v1/users/password': { access: 'USER_ONLY', domain: 'users' },
  'POST /api/v1/users/export-data': { access: 'USER_ONLY', domain: 'users' },
  'DELETE /api/v1/users/account': { access: 'USER_ONLY', domain: 'users' },

  // Organizations & Memberships
  'GET /api/v1/organizations': { access: 'USER_ONLY', domain: 'organizations' },
  'POST /api/v1/organizations': { access: 'USER_ONLY', domain: 'organizations' },
  'POST /api/v1/organizations/invitations/accept': { access: 'USER_ONLY', domain: 'organizations' },
  'GET /api/v1/organizations/:id': { access: 'ORG_PARAM', allowedRoles: ALL_ORG_ROLES, domain: 'organizations' },
  'GET /api/v1/organizations/:id/members': { access: 'ORG_PARAM', allowedRoles: ALL_ORG_ROLES, domain: 'organizations' },
  'POST /api/v1/organizations/:id/members': { access: 'ORG_PARAM', allowedRoles: ADMIN_ROLES, domain: 'organizations' },
  'PATCH /api/v1/organizations/:id/members/:memberId': { access: 'ORG_PARAM', allowedRoles: ADMIN_ROLES, domain: 'organizations' },
  'DELETE /api/v1/organizations/:id/members/:memberId': { access: 'ORG_PARAM', allowedRoles: ADMIN_ROLES, domain: 'organizations' },
  'POST /api/v1/organizations/:id/invitations/:invitationId/resend': { access: 'ORG_PARAM', allowedRoles: ADMIN_ROLES, domain: 'organizations' },
  'DELETE /api/v1/organizations/:id/invitations/:invitationId': { access: 'ORG_PARAM', allowedRoles: ADMIN_ROLES, domain: 'organizations' },
  'GET /api/v1/organizations/:id/reminder-defaults': { access: 'ORG_PARAM', allowedRoles: ALL_ORG_ROLES, domain: 'organizations' },
  'PUT /api/v1/organizations/:id/reminder-defaults': { access: 'ORG_PARAM', allowedRoles: ADMIN_ROLES, domain: 'organizations' },
  'GET /api/v1/organizations/:id/ai-settings': { access: 'ORG_PARAM', allowedRoles: ALL_ORG_ROLES, domain: 'organizations' },
  'PUT /api/v1/organizations/:id/ai-settings': { access: 'ORG_PARAM', allowedRoles: ADMIN_ROLES, domain: 'organizations' },
  'GET /api/v1/organizations/:id/storage-settings': { access: 'ORG_PARAM', allowedRoles: ALL_ORG_ROLES, domain: 'organizations' },
  'PUT /api/v1/organizations/:id/storage-settings': { access: 'ORG_PARAM', allowedRoles: ADMIN_ROLES, domain: 'organizations' },

  // Dashboard & Analytics
  'GET /api/v1/dashboard/stats': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'dashboard' },
  'GET /api/v1/dashboard/activity': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'dashboard' },
  'GET /api/v1/dashboard/deadlines': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'dashboard' },
  'GET /api/v1/dashboard/recent': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'dashboard' },
  'GET /api/v1/analytics/overview': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'analytics' },
  'GET /api/v1/analytics/export.csv': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'analytics' },

  // Categories (dual mount)
  ...buildCategoryEntries('/api/v1/agreement-categories'),
  ...buildCategoryEntries('/api/v1/categories'),

  // Agreements Core & Versions
  'GET /api/v1/agreements': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'agreements' },
  'POST /api/v1/agreements': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, domain: 'agreements' },
  'POST /api/v1/agreements/bulk': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'agreements' },
  'GET /api/v1/agreements/:id': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'agreements' },
  'PUT /api/v1/agreements/:id': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'agreements' },
  'PATCH /api/v1/agreements/:id/autosave': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'agreements' },
  'PATCH /api/v1/agreements/:id/status': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'agreements' },
  'POST /api/v1/agreements/:id/duplicate': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, domain: 'agreements' },
  'POST /api/v1/agreements/:id/archive': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'agreements' },
  'POST /api/v1/agreements/:id/unarchive': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'agreements' },
  'DELETE /api/v1/agreements/:id': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'agreements' },
  'GET /api/v1/agreements/:id/versions': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'versions' },
  'GET /api/v1/agreements/:id/versions/compare': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'versions' },
  'GET /api/v1/agreements/:id/versions/:versionNumber': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'versions' },
  'POST /api/v1/agreements/:id/versions/:versionNumber/restore': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, domain: 'versions' },

  // Integrity & Documents & Attachments
  'POST /api/v1/agreements/:id/integrity-check': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, domain: 'integrity' },
  'GET /api/v1/agreements/:id/integrity-checks': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'integrity' },
  'GET /api/v1/agreements/:id/integrity-checks/:checkId': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'integrity' },
  'POST /api/v1/agreements/:id/documents/pdf': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'documents' },
  'GET /api/v1/agreements/:id/documents': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'documents' },
  'GET /api/v1/agreements/:id/documents/:documentId': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'documents' },
  'GET /api/v1/agreements/:id/documents/:documentId/download': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'documents' },
  'POST /api/v1/agreements/:id/attachments': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'attachments' },
  'GET /api/v1/agreements/:id/attachments': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'attachments' },
  'GET /api/v1/agreements/:id/attachments/:attachmentId/download': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'attachments' },
  'DELETE /api/v1/agreements/:id/attachments/:attachmentId': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'attachments' },

  // Org Documents Library
  'GET /api/v1/documents/storage-usage': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'documents' },
  'GET /api/v1/documents/library': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'documents' },
  'GET /api/v1/documents': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'documents' },
  'GET /api/v1/documents/:id': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'documents' },
  'GET /api/v1/documents/:id/download': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'documents' },

  // Collaboration & Signing Creator Endpoints
  'POST /api/v1/agreements/:id/send': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'collaboration' },
  'POST /api/v1/agreements/:id/invitations/:partyId/resend': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'collaboration' },
  'DELETE /api/v1/agreements/:id/invitations/:partyId': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'collaboration' },
  'GET /api/v1/agreements/:id/signing-status': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'collaboration' },
  'POST /api/v1/agreements/:id/cancel': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'collaboration' },

  // Notifications & Reminders
  'GET /api/v1/agreements/:id/reminders': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'reminders' },
  'POST /api/v1/agreements/:id/reminders': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'reminders' },
  'GET /api/v1/notifications': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'notifications' },
  'GET /api/v1/notifications/unread-count': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'notifications' },
  'GET /api/v1/notifications/preferences': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'notifications' },
  'PUT /api/v1/notifications/preferences': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'notifications' },
  'POST /api/v1/notifications/read-all': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'notifications' },
  'POST /api/v1/notifications/:id/read': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'notifications' },
  'POST /api/v1/notifications/:id/unread': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'notifications' },
  'DELETE /api/v1/notifications/:id': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'notifications' },
  'GET /api/v1/reminders': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'reminders' },
  'DELETE /api/v1/reminders/:id': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, memberRequiresOwnership: true, domain: 'reminders' },

  // AI Agreement Assistant
  'POST /api/v1/ai/draft-clause': { access: 'ORG_MEMBER', allowedRoles: WRITER_ROLES, domain: 'ai' },
  'POST /api/v1/ai/explain-clause': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'ai' },
  'POST /api/v1/ai/summarize': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'ai' },
  'POST /api/v1/ai/review-risks': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'ai' },
  'POST /api/v1/ai/chat': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'ai' },
  'GET /api/v1/ai/conversations': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'ai' },
  'GET /api/v1/ai/conversations/:id': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'ai' },
  'PATCH /api/v1/ai/conversations/:id': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'ai' },
  'DELETE /api/v1/ai/conversations/:id': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'ai' },
  'POST /api/v1/ai/messages/:id/feedback': { access: 'ORG_MEMBER', allowedRoles: ALL_ORG_ROLES, domain: 'ai' },

  // Public Signing Portal (Token-Authenticated)
  'POST /api/v1/signing/open': { access: 'PUBLIC_TOKEN', domain: 'signing' },
  'POST /api/v1/signing/consent': { access: 'PUBLIC_TOKEN', domain: 'signing' },
  'POST /api/v1/signing/sign': { access: 'PUBLIC_TOKEN', domain: 'signing' },
  'POST /api/v1/signing/decline': { access: 'PUBLIC_TOKEN', domain: 'signing' },
  'POST /api/v1/signing/review': { access: 'PUBLIC_TOKEN', domain: 'signing' },
  'POST /api/v1/signing/download': { access: 'PUBLIC_TOKEN', domain: 'signing' },
  'POST /api/v1/signing/attachments/:attachmentId/download': { access: 'PUBLIC_TOKEN', domain: 'signing' },
};
