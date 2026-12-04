import { apiClient } from './api';
import { isServiceReal } from './serviceMode';

export interface ReminderItem {
  id: string;
  organizationId: string;
  agreementId: string;
  agreementPartyId: string | null;
  recipientType: 'SIGNER' | 'CREATOR';
  recipientEmail: string;
  recipientName: string;
  reminderType: 'SIGNING_NUDGE' | 'EXPIRING_SOON' | 'MANUAL';
  isAuto: boolean;
  scheduledFor: string;
  status: 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED' | 'CANCELLED';
  attemptCount: number;
  sentAt: string | null;
  cancelledAt: string | null;
  lastError: string | null;
  message: string | null;
  agreement?: {
    id: string;
    title: string;
    referenceNumber: string;
    status: string;
    expirationDate: string | null;
  };
}

export interface OrgReminderDefaults {
  organizationId: string;
  enabled: boolean;
  signingReminderDays: number[];
  expirationReminderDays: number[];
  maxDailyPerSigner: number;
  defaultSendHour: number;
  updatedAt: string | null;
}

function buildHeaders(orgId?: string): Record<string, string> {
  return orgId ? { 'X-Organization-ID': orgId } : {};
}

export const remindersService = {
  isReal(): boolean {
    return isServiceReal('reminders');
  },

  async listAgreementReminders(agreementId: string, orgId?: string): Promise<ReminderItem[]> {
    const res = await apiClient.get<{ data: { items: ReminderItem[] } }>(
      `/agreements/${agreementId}/reminders`,
      buildHeaders(orgId)
    );
    return (res as any).data?.items || (res as any).items || [];
  },

  async createAgreementReminder(
    agreementId: string,
    payload: {
      agreementPartyId?: string;
      recipientType?: 'SIGNER' | 'CREATOR';
      scheduledFor: string;
      message?: string;
    },
    orgId?: string
  ): Promise<ReminderItem> {
    const res = await apiClient.post<{ data: ReminderItem }>(
      `/agreements/${agreementId}/reminders`,
      payload,
      buildHeaders(orgId)
    );
    return (res as any).data || res;
  },

  async cancelReminder(reminderId: string, orgId?: string): Promise<ReminderItem> {
    const res = await apiClient.delete<{ data: ReminderItem }>(
      `/reminders/${reminderId}`,
      buildHeaders(orgId)
    );
    return (res as any).data || res;
  },

  async listOrgReminders(
    params: { from?: string; to?: string; status?: string; limit?: number } = {},
    orgId?: string
  ): Promise<ReminderItem[]> {
    const qs = new URLSearchParams();
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    if (params.status) qs.set('status', params.status);
    if (params.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    const res = await apiClient.get<{ data: { items: ReminderItem[] } }>(
      `/reminders${q ? `?${q}` : ''}`,
      buildHeaders(orgId)
    );
    return (res as any).data?.items || (res as any).items || [];
  },

  async getOrgDefaults(organizationId: string): Promise<OrgReminderDefaults> {
    const res = await apiClient.get<{ data: OrgReminderDefaults }>(
      `/organizations/${organizationId}/reminder-defaults`,
      buildHeaders(organizationId)
    );
    return (res as any).data || res;
  },

  async updateOrgDefaults(
    organizationId: string,
    payload: Partial<Omit<OrgReminderDefaults, 'organizationId' | 'updatedAt'>>
  ): Promise<OrgReminderDefaults> {
    const res = await apiClient.put<{ data: OrgReminderDefaults }>(
      `/organizations/${organizationId}/reminder-defaults`,
      payload,
      buildHeaders(organizationId)
    );
    return (res as any).data || res;
  },
};
