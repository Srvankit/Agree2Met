/**
 * Typed 14-event notification catalogue for Agree2Met Phase 8.
 */

export const NOTIFICATION_EVENT_TYPES = [
  'AGREEMENT_SENT',
  'INVITATION_VIEWED',
  'AGREEMENT_CONSENT_GIVEN',
  'AGREEMENT_SIGNED',
  'AGREEMENT_COMPLETED',
  'EXECUTED_PDF_READY',
  'DOCUMENT_GENERATION_FAILED',
  'AGREEMENT_DECLINED',
  'REVIEW_APPROVED',
  'REVIEW_CHANGES_REQUESTED',
  'AGREEMENT_CANCELLED',
  'AGREEMENT_EXPIRING_SOON',
  'AGREEMENT_EXPIRED',
  'REMINDER_SENT',
  'INTEGRITY_ALERT',
] as const;

export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

export type NotificationCategory = 'AGREEMENT' | 'SIGNING' | 'REVIEW' | 'DOCUMENTS' | 'REMINDER' | 'SECURITY';

export interface NotificationEventMetadata {
  eventType: NotificationEventType;
  label: string;
  description: string;
  category: NotificationCategory;
  defaultInApp: boolean;
  defaultEmail: boolean;
  /** Security-critical notices bypass user email opt-outs, quiet hours, and digest batching */
  isSecurityCritical: boolean;
}

export const NOTIFICATION_EVENT_CATALOGUE: Record<NotificationEventType, NotificationEventMetadata> = {
  AGREEMENT_SENT: {
    eventType: 'AGREEMENT_SENT',
    label: 'Agreement Dispatched',
    description: 'Notify when an agreement is dispatched to parties for review or signing.',
    category: 'AGREEMENT',
    defaultInApp: true,
    defaultEmail: false,
    isSecurityCritical: false,
  },
  INVITATION_VIEWED: {
    eventType: 'INVITATION_VIEWED',
    label: 'Invitation Viewed',
    description: 'Notify when a counterparty opens their signing or review invitation link.',
    category: 'SIGNING',
    defaultInApp: true,
    defaultEmail: false,
    isSecurityCritical: false,
  },
  AGREEMENT_CONSENT_GIVEN: {
    eventType: 'AGREEMENT_CONSENT_GIVEN',
    label: 'Electronic Consent Recorded',
    description: 'Notify when a participant confirms electronic transaction consent.',
    category: 'SIGNING',
    defaultInApp: true,
    defaultEmail: false,
    isSecurityCritical: false,
  },
  AGREEMENT_SIGNED: {
    eventType: 'AGREEMENT_SIGNED',
    label: 'Signature Recorded',
    description: 'Notify when a party signs an agreement.',
    category: 'SIGNING',
    defaultInApp: true,
    defaultEmail: true,
    isSecurityCritical: false,
  },
  AGREEMENT_COMPLETED: {
    eventType: 'AGREEMENT_COMPLETED',
    label: 'Agreement Completed',
    description: 'Notify when all required signers have signed and the agreement is complete.',
    category: 'AGREEMENT',
    defaultInApp: true,
    defaultEmail: true,
    isSecurityCritical: false,
  },
  EXECUTED_PDF_READY: {
    eventType: 'EXECUTED_PDF_READY',
    label: 'Executed PDF Ready',
    description: 'Notify when the final executed PDF and Certificate of Completion finish generating.',
    category: 'DOCUMENTS',
    defaultInApp: true,
    defaultEmail: false,
    isSecurityCritical: false,
  },
  DOCUMENT_GENERATION_FAILED: {
    eventType: 'DOCUMENT_GENERATION_FAILED',
    label: 'Document Generation Issue',
    description: 'Notify when generating an agreement PDF fails after automated retries.',
    category: 'DOCUMENTS',
    defaultInApp: true,
    defaultEmail: true,
    isSecurityCritical: false,
  },
  AGREEMENT_DECLINED: {
    eventType: 'AGREEMENT_DECLINED',
    label: 'Agreement Declined',
    description: 'Notify when a counterparty declines to sign an agreement.',
    category: 'SIGNING',
    defaultInApp: true,
    defaultEmail: true,
    isSecurityCritical: false,
  },
  REVIEW_APPROVED: {
    eventType: 'REVIEW_APPROVED',
    label: 'Review Approved',
    description: 'Notify when a reviewer approves an agreement.',
    category: 'REVIEW',
    defaultInApp: true,
    defaultEmail: true,
    isSecurityCritical: false,
  },
  REVIEW_CHANGES_REQUESTED: {
    eventType: 'REVIEW_CHANGES_REQUESTED',
    label: 'Changes Requested',
    description: 'Notify when a reviewer requests changes on an agreement.',
    category: 'REVIEW',
    defaultInApp: true,
    defaultEmail: true,
    isSecurityCritical: false,
  },
  AGREEMENT_CANCELLED: {
    eventType: 'AGREEMENT_CANCELLED',
    label: 'Agreement Cancelled',
    description: 'Notify when an active agreement is cancelled.',
    category: 'AGREEMENT',
    defaultInApp: true,
    defaultEmail: true,
    isSecurityCritical: false,
  },
  AGREEMENT_EXPIRING_SOON: {
    eventType: 'AGREEMENT_EXPIRING_SOON',
    label: 'Agreement Expiring Soon',
    description: 'Notify ahead of an agreement expiration deadline.',
    category: 'REMINDER',
    defaultInApp: true,
    defaultEmail: true,
    isSecurityCritical: false,
  },
  AGREEMENT_EXPIRED: {
    eventType: 'AGREEMENT_EXPIRED',
    label: 'Agreement Expired',
    description: 'Notify when an invitation or agreement expires automatically.',
    category: 'AGREEMENT',
    defaultInApp: true,
    defaultEmail: true,
    isSecurityCritical: false,
  },
  REMINDER_SENT: {
    eventType: 'REMINDER_SENT',
    label: 'Reminder Dispatched',
    description: 'Notify when an automated or manual reminder is delivered.',
    category: 'REMINDER',
    defaultInApp: true,
    defaultEmail: false,
    isSecurityCritical: false,
  },
  INTEGRITY_ALERT: {
    eventType: 'INTEGRITY_ALERT',
    label: 'Document Integrity Alert',
    description: 'Security alert when hash verification, audit chain continuity, or S3 storage objects fail integrity verification.',
    category: 'SECURITY',
    defaultInApp: true,
    defaultEmail: true,
    isSecurityCritical: true,
  },
};

export function isValidNotificationEventType(value: string): value is NotificationEventType {
  return Object.prototype.hasOwnProperty.call(NOTIFICATION_EVENT_CATALOGUE, value);
}

/**
 * Validates that notification deep-link paths are strictly relative `/app/...` routes
 * and contain no external schemes, fragments, or embedded secrets.
 */
export function sanitizeRelativeLinkPath(linkPath?: string | null): string | null {
  if (!linkPath) return null;
  const trimmed = linkPath.trim();
  if (!trimmed.startsWith('/app')) {
    return null;
  }
  if (trimmed.startsWith('//') || trimmed.includes('#') || /[a-zA-Z]+:/.test(trimmed)) {
    return null;
  }
  const qParts = trimmed.split('?');
  if (qParts.length > 2) {
    return null;
  }
  const [pathname, query] = qParts;
  if (pathname !== '/app') {
    if (!pathname.startsWith('/app/')) return null;
    const segments = pathname.slice(5).split('/');
    if (segments.some((seg) => !seg || !/^[a-zA-Z0-9._~-]+$/.test(seg))) {
      return null;
    }
  }
  if (query !== undefined && !/^[a-zA-Z0-9=&._~%-]+$/.test(query)) {
    return null;
  }
  return trimmed;
}
