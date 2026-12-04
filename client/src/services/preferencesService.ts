import { apiClient } from './api';
import { isServiceReal } from './serviceMode';

export interface NotificationEventPref {
  eventType: string;
  label: string;
  description: string;
  category: string;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  isSecurityCritical: boolean;
}

export interface NotificationSettings {
  timezone: string;
  digestMode: 'IMMEDIATE' | 'DAILY_DIGEST';
  digestHour: number;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
}

export interface NotificationPreferencesPayload {
  settings: NotificationSettings;
  events: NotificationEventPref[];
  securityEmailPolicy: {
    locked: boolean;
    notice: string;
  };
}

function buildHeaders(orgId?: string): Record<string, string> {
  return orgId ? { 'X-Organization-ID': orgId } : {};
}

export const preferencesService = {
  isReal(): boolean {
    return isServiceReal('preferences');
  },

  async getPreferences(orgId?: string): Promise<NotificationPreferencesPayload> {
    const res = await apiClient.get<{ data: NotificationPreferencesPayload }>(
      '/notifications/preferences',
      buildHeaders(orgId)
    );
    return (res as any).data || res;
  },

  async updatePreferences(
    payload: {
      settings?: Partial<NotificationSettings>;
      events?: Array<{ eventType: string; inAppEnabled: boolean; emailEnabled: boolean }>;
    },
    orgId?: string
  ): Promise<NotificationPreferencesPayload> {
    const res = await apiClient.put<{ data: NotificationPreferencesPayload }>(
      '/notifications/preferences',
      payload,
      buildHeaders(orgId)
    );
    return (res as any).data || res;
  },
};
