import { apiClient } from './api';
import { isServiceReal } from './serviceMode';

export interface NotificationItem {
  id: string;
  organizationId: string;
  userId: string;
  agreementId: string | null;
  eventType: string;
  title: string;
  body: string;
  linkPath: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  nextCursor: string | null;
  hasMore: boolean;
  unreadCount: number;
}

const etagCacheByOrg = new Map<string, { etag: string | null; unreadCount: number }>();

function buildHeaders(orgId?: string): Record<string, string> {
  return orgId ? { 'X-Organization-ID': orgId } : {};
}

export const notificationsService = {
  isReal(): boolean {
    return isServiceReal('notifications');
  },

  clearCache(orgId?: string): void {
    if (orgId) {
      etagCacheByOrg.delete(orgId);
    } else {
      etagCacheByOrg.clear();
    }
  },

  getCachedUnreadCount(orgId = 'default'): number | undefined {
    return etagCacheByOrg.get(orgId)?.unreadCount;
  },

  async list(
    params: { unreadOnly?: boolean; eventType?: string; cursor?: string; limit?: number } = {},
    orgId?: string
  ): Promise<NotificationListResponse> {
    const qs = new URLSearchParams();
    if (params.unreadOnly) qs.set('unreadOnly', 'true');
    if (params.eventType) qs.set('eventType', params.eventType);
    if (params.cursor) qs.set('cursor', params.cursor);
    if (params.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    const res = await apiClient.get<{ data: NotificationListResponse }>(
      `/notifications${query ? `?${query}` : ''}`,
      buildHeaders(orgId)
    );
    return (res as any).data || res;
  },

  async pollUnreadCount(orgId = 'default'): Promise<{ unreadCount: number; notModified: boolean }> {
    const cached = etagCacheByOrg.get(orgId);
    const result = await apiClient.getWithEtag<{ unreadCount: number }>(
      '/notifications/unread-count',
      orgId && orgId !== 'default' ? { 'X-Organization-ID': orgId } : {},
      cached?.etag || null
    );

    if (result.notModified && cached) {
      return { unreadCount: cached.unreadCount, notModified: true };
    }

    const unreadCount = result.data?.unreadCount ?? 0;
    etagCacheByOrg.set(orgId, { etag: result.etag, unreadCount });
    return { unreadCount, notModified: false };
  },

  async markRead(notificationId: string, orgId?: string): Promise<NotificationItem> {
    const res = await apiClient.post<{ data: NotificationItem }>(
      `/notifications/${notificationId}/read`,
      {},
      buildHeaders(orgId)
    );
    etagCacheByOrg.delete(orgId || 'default');
    return (res as any).data || res;
  },

  async markUnread(notificationId: string, orgId?: string): Promise<NotificationItem> {
    const res = await apiClient.post<{ data: NotificationItem }>(
      `/notifications/${notificationId}/unread`,
      {},
      buildHeaders(orgId)
    );
    etagCacheByOrg.delete(orgId || 'default');
    return (res as any).data || res;
  },

  async markAllRead(orgId?: string): Promise<{ updatedCount: number }> {
    const res = await apiClient.post<{ data: { updatedCount: number } }>(
      '/notifications/read-all',
      {},
      buildHeaders(orgId)
    );
    etagCacheByOrg.delete(orgId || 'default');
    return (res as any).data || res;
  },

  async remove(notificationId: string, orgId?: string): Promise<{ deleted: boolean; id: string }> {
    const res = await apiClient.delete<{ data: { deleted: boolean; id: string } }>(
      `/notifications/${notificationId}`,
      buildHeaders(orgId)
    );
    etagCacheByOrg.delete(orgId || 'default');
    return (res as any).data || res;
  },
};

if (typeof window !== 'undefined') {
  window.addEventListener('agree2met:clear-workspace-caches', () => {
    notificationsService.clearCache();
  });
}
