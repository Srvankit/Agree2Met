import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { authService } from '../services/authService';
import { userService } from '../services/userService';
import { organizationsService } from '../services/organizationsService';
import { integrityService } from '../services/integrityService';
import { remindersService } from '../services/remindersService';
import { categoriesService } from '../services/categoriesService';
import { attachmentsService } from '../services/attachmentsService';
import { dashboardService } from '../services/dashboardService';
import { analyticsService } from '../services/analyticsService';
import { aiService } from '../services/aiService';
import { documentsService } from '../services/documentsService';
import { signingService } from '../services/signingService';
import * as serviceMode from '../services/serviceMode';

describe('Phase 11A.3 — Client Services Unit & Branch Coverage', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.cookie = 'csrf_token=csrf-unit-123; path=/';
    (globalThis as any).URL.createObjectURL = vi.fn(() => 'blob:mock-avatar-url');
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
  });

  it('covers authService mock and real branches', async () => {
    const modeSpy = vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(false);
    expect(serviceMode.isFullDemoMode()).toBe(false);
    expect((await authService.getSession())?.email).toBe('alex@agree2met.com');
    const mockLogin = await authService.login('alex@agree2met.com');
    expect(mockLogin.user.email).toBe('alex@agree2met.com');
    expect((await authService.getSession())?.name).toBe('Alex Morgan');
    await authService.register({ firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com' });
    await authService.logout();
    expect((await authService.verifyEmail('tok')).message).toContain('verified');
    expect((await authService.resendVerification('a@b.com')).message).toContain('resent');
    expect((await authService.forgotPassword('a@b.com')).message).toContain('sent');
    expect((await authService.resetPassword('tok', 'NewPass!2026')).message).toContain('reset');
    expect((await authService.getSessions()).sessions).toHaveLength(1);
    expect((await authService.revokeSession('s1')).message).toContain('revoked');
    expect((await authService.switchRole('Admin')).role).toBe('Admin');

    modeSpy.mockReturnValue(true);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: {
          id: 'u1',
          email: 'u1@acme.test',
          profile: { displayName: 'U One' },
          organizations: [{ id: 'o1', name: 'Acme', slug: 'acme', role: 'OWNER' }],
          sessions: [{ id: 's1' }],
          message: 'ok',
        },
      }),
    } as any);

    const session = await authService.getSession();
    expect(session?.id).toBe('u1');
    await authService.login('u1@acme.test', 'pw');
    await authService.register({ firstName: 'U', lastName: 'One', email: 'u1@acme.test', password: 'pw' });
    await authService.verifyEmail('tok');
    await authService.resendVerification('u1@acme.test');
    await authService.forgotPassword('u1@acme.test');
    await authService.resetPassword('tok', 'pw');
    await authService.getSessions();
    await authService.revokeSession('s1');
    await authService.logout();
  });

  it('covers userService and organizationsService mock and real branches', async () => {
    const modeSpy = vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(false);
    const prof = await userService.getProfile();
    expect(prof.user.email).toBe('alex@agree2met.com');
    await userService.updateProfile({ displayName: 'Alex Updated' });
    await userService.uploadAvatar(new File(['png'], 'avatar.png', { type: 'image/png' }));
    await userService.changePassword('old', 'new');
    await userService.exportUserData();
    await userService.deleteAccount('DELETE', 'pw');

    await organizationsService.getOrganizations();
    await organizationsService.createOrganization('NewCo');
    await organizationsService.getOrganizationById('o1');
    await organizationsService.getMembers('o1');
    await organizationsService.inviteMember('o1', 'mate@example.com', 'MEMBER');
    await organizationsService.acceptInvitation('tok');
    await organizationsService.updateMemberRole('o1', 'm1', 'ADMIN');
    await organizationsService.removeMember('o1', 'm1');
    await organizationsService.resendInvitation('o1', 'i1');
    await organizationsService.revokeInvitation('o1', 'i1');

    modeSpy.mockReturnValue(true);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { ok: true, organization: { id: 'o1' } } }),
    } as any);

    await userService.getProfile();
    await userService.updateProfile({ firstName: 'A' });
    await userService.uploadAvatar(new File(['png'], 'avatar.png', { type: 'image/png' }));
    await userService.changePassword('old', 'new');
    await userService.exportUserData();
    await userService.deleteAccount('DELETE', 'pw');

    await organizationsService.getOrganizations();
    await organizationsService.createOrganization('RealCo');
    await organizationsService.getOrganizationById('o1');
    await organizationsService.getMembers('o1');
    await organizationsService.inviteMember('o1', 'm@co.test', 'MEMBER');
    await organizationsService.acceptInvitation('tok');
    await organizationsService.updateMemberRole('o1', 'm1', 'ADMIN');
    await organizationsService.removeMember('o1', 'm1');
    await organizationsService.resendInvitation('o1', 'i1');
    await organizationsService.revokeInvitation('o1', 'i1');
  });

  it('covers integrityService, remindersService, categoriesService, and attachmentsService API flows', async () => {
    const modeSpy = vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(false);
    expect((await integrityService.triggerCheck('ag1')).overallResult).toBe('OK');
    expect(await integrityService.listChecks('ag1')).toEqual([]);

    modeSpy.mockReturnValue(true);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { id: 'chk1', status: 'OK', overallResult: 'OK' } }),
    } as any);

    await integrityService.triggerCheck('ag1', 'org1');
    await integrityService.listChecks('ag1', 'org1');
    const polled = await integrityService.pollUntilComplete('ag1', 'chk1', 2, 10, 'org1');
    expect(polled.status).toBe('OK');

    await remindersService.listAgreementReminders('ag1', 'org1');
    await remindersService.createAgreementReminder('ag1', { scheduledFor: '2026-12-10T10:00:00Z' }, 'org1');
    await remindersService.cancelReminder('rem1', 'org1');
    await remindersService.listOrgReminders({ from: '2026-12-01', to: '2026-12-31', status: 'PENDING', limit: 10 }, 'org1');
    await remindersService.getOrgDefaults('org1');
    await remindersService.updateOrgDefaults('org1', { enabled: true });

    await categoriesService.getCategories();

    await attachmentsService.listAttachments('ag1', 'org1');
    await attachmentsService.getDownloadUrl('ag1', 'att1', 'inline', 'org1');
    await attachmentsService.deleteAttachment('ag1', 'att1', 'org1');
    await attachmentsService.getStorageUsage('org1');
    await attachmentsService.getOrgStorageSettings('org1');
    await attachmentsService.updateOrgStorageSettings('org1', {
      storageQuotaBytes: 1024 * 1024,
      purgeRetentionDays: 30,
      maxUploadBytes: 5 * 1024 * 1024,
    });
  });

  it('covers dashboardService, analyticsService, aiService, documentsService, attachments XHR, and signingService', async () => {
    const modeSpy = vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(false);

    // Dashboard & Analytics mock branches
    expect((await dashboardService.getStats()).total).toBeGreaterThanOrEqual(0);
    expect((await dashboardService.getActivity()).data.length).toBeGreaterThanOrEqual(1);
    expect(await dashboardService.getDeadlines()).toEqual([]);
    expect(await dashboardService.getRecent()).toEqual([]);
    expect((await analyticsService.getOverview()).summary.totalCreated).toBe(42);

    // Documents mock branches
    const createdDoc = await documentsService.requestPdf('ag-mock', { versionNumber: 1 });
    expect((await documentsService.getAgreementDocuments('ag-mock')).length).toBeGreaterThanOrEqual(1);
    expect((await documentsService.getDocumentById(createdDoc.id)).id).toBe(createdDoc.id);
    expect((await documentsService.downloadDocument(createdDoc.id)).filename).toContain(createdDoc.id);
    expect((await documentsService.listOrganizationDocuments()).documents.length).toBeGreaterThanOrEqual(1);

    // Attachments mock branches
    const file = new File(['hello'], 'note.pdf', { type: 'application/pdf' });
    const uploadedMock = await attachmentsService.uploadAttachment('ag-mock', file, { onProgress: vi.fn() });
    await attachmentsService.deleteAttachment('ag-mock', uploadedMock.id);
    expect((await attachmentsService.getStorageUsage('org1')).quotaBytes).toBeGreaterThan(0);
    expect((await attachmentsService.getOrgStorageSettings('org1')).purgeRetentionDays).toBe(30);

    // Signing mock branches
    expect((await signingService.giveConsent('tok')).success).toBe(true);
    expect((await signingService.signDocument({ token: 'tok', signatureType: 'TYPED', typedName: 'Alex' })).status).toBe('COMPLETED');
    expect((await signingService.declineDocument('tok', 'No thanks')).status).toBe('REJECTED');
    expect((await signingService.submitReview('tok', 'APPROVED', 'LGTM')).decision).toBe('APPROVED');
    expect((await signingService.downloadDocument('tok')).expiresIn).toBe(300);
    expect((await signingService.downloadAttachment('tok', 'att-1')).filename).toBe('attachment.pdf');

    // Switch to real mode
    modeSpy.mockReturnValue(true);
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/analytics/export.csv')) {
        return {
          ok: true,
          status: 200,
          blob: async () => new Blob(['col\nval'], { type: 'text/csv' }),
        } as any;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            id: 'doc-real-1',
            status: 'READY',
            total: 5,
            items: [],
            summary: { totalCreated: 5 },
            documents: [],
            pagination: { total: 0, page: 1, limit: 10, totalPages: 1 },
            aiEnabled: true,
            organizationId: 'org1',
            downloadUrl: 'https://s3.example.test/doc.pdf',
            filename: 'doc.pdf',
            success: true,
            decision: 'APPROVED',
          },
          meta: { total: 1 },
        }),
      } as any;
    });

    await dashboardService.getStats('org1');
    await dashboardService.getActivity(1, 5, 'org1');
    await dashboardService.getDeadlines(14, 'org1');
    await dashboardService.getRecent(5, 'org1');

    await analyticsService.getOverview({ from: '2026-01-01', to: '2026-12-31', granularity: 'month', timezone: 'UTC' }, 'org1');
    const csvBlob = await analyticsService.exportCsv({ from: '2026-01-01', to: '2026-12-31' }, 'org1');
    expect(csvBlob.size).toBeGreaterThan(0);

    aiService.clearCache();
    await aiService.draftClause({ prompt: 'Draft SLA' }, 'org1');
    await aiService.explainClause({ clauseText: 'Term' }, 'org1');
    await aiService.summarize({ agreementId: 'ag1' }, 'org1');
    await aiService.reviewRisks({ agreementId: 'ag1' }, 'org1');
    await aiService.chat({ prompt: 'Hello' }, 'org1');
    await aiService.listConversations({ limit: 5 }, 'org1');
    await aiService.getConversation('conv1', 'org1');
    await aiService.renameConversation('conv1', 'Renamed', 'org1');
    await aiService.submitFeedback('msg1', 'UP', 'org1');
    await aiService.deleteConversation('conv1', 'org1');
    await aiService.getOrgAiSettings('org1', true);
    await aiService.getOrgAiSettings('org1');
    await aiService.updateOrgAiSettings('org1', { aiEnabled: true });
    aiService.clearCache('org1');

    await documentsService.requestPdf('ag1', { versionNumber: 1 }, 'org1');
    await documentsService.getAgreementDocuments('ag1', 'org1');
    await documentsService.getDocumentById('doc-real-1', 'org1');
    await documentsService.downloadDocument('doc-real-1', 'org1');
    await documentsService.pollPdfUntilReady('doc-real-1', 1, 1, 'org1');
    await documentsService.listOrganizationDocuments({ page: 1, limit: 10, status: 'READY', search: 'NDA' }, 'org1');
    await attachmentsService.listUnifiedLibrary({ page: 1, limit: 10, kind: 'PDF', status: 'READY', search: 'NDA' }, 'org1');

    await signingService.giveConsent('tok');
    await signingService.signDocument({ token: 'tok', signatureType: 'TYPED', typedName: 'Real', documentHash: 'h', fontId: 'f1' });
    await signingService.declineDocument('tok', 'Declined');
    await signingService.submitReview('tok', 'CHANGES_REQUESTED', 'Fix clause 2');
    await signingService.downloadDocument('tok');
    await signingService.downloadAttachment('tok', 'att-1', 'inline');

    // Real-mode XHR upload path in attachmentsService
    const originalXhr = (globalThis as any).XMLHttpRequest;
    class MockXhr {
      upload: Record<string, any> = {};
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      status = 201;
      responseText = JSON.stringify({ success: true, data: { id: 'att-real-1', originalFilename: 'note.pdf' } });
      open() {}
      setRequestHeader() {}
      abort() { this.onabort?.(); }
      send() {
        this.upload['onprogress']?.({ lengthComputable: true, loaded: 5, total: 5 });
        this.onload?.();
      }
    }
    (globalThis as any).XMLHttpRequest = MockXhr;
    try {
      const uploadedReal = await attachmentsService.uploadAttachment('ag1', file, { orgId: 'org1', onProgress: vi.fn() });
      expect(uploadedReal.id).toBe('att-real-1');
    } finally {
      (globalThis as any).XMLHttpRequest = originalXhr;
    }
  });
});
