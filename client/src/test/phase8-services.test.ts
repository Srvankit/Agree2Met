import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiClient } from '../services/api';
import { notificationsService } from '../services/notificationsService';
import { preferencesService } from '../services/preferencesService';
import { remindersService } from '../services/remindersService';

describe('Phase 8 Frontend Services — Notifications, ETag Polling, Preferences & Reminders', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    notificationsService.clearCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    notificationsService.clearCache();
  });

  it('pollUnreadCount caches ETag per organization, handles 304 Not Modified, and resets on org switch / clearCache', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // First poll for org-1 -> 200 with ETag W/"e1" and count 4
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { unreadCount: 4 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ETag: 'W/"e1"' },
      })
    );
    const p1 = await notificationsService.pollUnreadCount('org-1');
    expect(p1).toEqual({ unreadCount: 4, notModified: false });
    expect((fetchSpy.mock.calls[0]?.[1]?.headers as Record<string, string>)['X-Organization-ID']).toBe('org-1');

    // Second poll for org-1 sends If-None-Match: W/"e1" -> server returns 304 -> cached count returned cleanly
    fetchSpy.mockResolvedValueOnce(
      new Response(null, { status: 304, headers: { ETag: 'W/"e1"' } })
    );
    const p2 = await notificationsService.pollUnreadCount('org-1');
    expect(p2).toEqual({ unreadCount: 4, notModified: true });
    expect((fetchSpy.mock.calls[1]?.[1]?.headers as Record<string, string>)['If-None-Match']).toBe('W/"e1"');

    // Polling org-2 does NOT send org-1's ETag!
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { unreadCount: 1 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ETag: 'W/"g1"' },
      })
    );
    const pOrg2 = await notificationsService.pollUnreadCount('org-2');
    expect(pOrg2).toEqual({ unreadCount: 1, notModified: false });
    expect((fetchSpy.mock.calls[2]?.[1]?.headers as Record<string, string>)['If-None-Match']).toBeUndefined();
    expect((fetchSpy.mock.calls[2]?.[1]?.headers as Record<string, string>)['X-Organization-ID']).toBe('org-2');
  });

  it('lists notifications with cursor/unreadOnly filters and executes read/unread/read-all/delete', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      success: true,
      data: { items: [{ id: 'n1', title: 'Signed', isRead: false }], nextCursor: 'c2', hasMore: true, unreadCount: 2 },
    });
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({ success: true, data: { id: 'n1', isRead: true } });
    const delSpy = vi.spyOn(apiClient, 'delete').mockResolvedValue({ success: true, data: { deleted: true, id: 'n1' } });

    const listRes = await notificationsService.list({ unreadOnly: true, cursor: 'c1', limit: 20 }, 'org-1');
    expect(listRes.nextCursor).toBe('c2');
    expect(getSpy).toHaveBeenCalledWith('/notifications?unreadOnly=true&cursor=c1&limit=20', {
      'X-Organization-ID': 'org-1',
    });

    await notificationsService.markRead('n1', 'org-1');
    expect(postSpy).toHaveBeenCalledWith('/notifications/n1/read', {}, { 'X-Organization-ID': 'org-1' });

    await notificationsService.markAllRead('org-1');
    expect(postSpy).toHaveBeenCalledWith('/notifications/read-all', {}, { 'X-Organization-ID': 'org-1' });

    await notificationsService.remove('n1', 'org-1');
    expect(delSpy).toHaveBeenCalledWith('/notifications/n1', { 'X-Organization-ID': 'org-1' });
  });

  it('fetches and updates preferencesService & remindersService endpoints with X-Organization-ID scoping', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      success: true,
      data: {
        settings: { timezone: 'UTC', digestMode: 'IMMEDIATE' },
        events: [],
        securityEmailPolicy: { locked: true, notice: 'Always on' },
      },
    });
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      success: true,
      data: { id: 'r1', status: 'PENDING' },
    });
    const putSpy = vi.spyOn(apiClient, 'put').mockResolvedValueOnce({
      success: true,
      data: { organizationId: 'org-1', enabled: true, maxDailyPerSigner: 3 },
    });

    const pref = await preferencesService.getPreferences('org-1');
    expect(pref.securityEmailPolicy.locked).toBe(true);
    expect(getSpy).toHaveBeenCalledWith('/notifications/preferences', { 'X-Organization-ID': 'org-1' });

    const rem = await remindersService.createAgreementReminder(
      'ag-1',
      { recipientType: 'SIGNER', agreementPartyId: 'p-1', scheduledFor: '2026-12-10T10:00:00.000Z', message: 'Nudge' },
      'org-1'
    );
    expect(rem.id).toBe('r1');
    expect(postSpy).toHaveBeenCalledWith(
      '/agreements/ag-1/reminders',
      { recipientType: 'SIGNER', agreementPartyId: 'p-1', scheduledFor: '2026-12-10T10:00:00.000Z', message: 'Nudge' },
      { 'X-Organization-ID': 'org-1' }
    );

    const orgDef = await remindersService.updateOrgDefaults('org-1', { maxDailyPerSigner: 3 });
    expect(orgDef.maxDailyPerSigner).toBe(3);
    expect(putSpy).toHaveBeenCalledWith(
      '/organizations/org-1/reminder-defaults',
      { maxDailyPerSigner: 3 },
      { 'X-Organization-ID': 'org-1' }
    );
  });
});
