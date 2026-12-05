import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { authService } from '../services/authService';
import { userService } from '../services/userService';
import { organizationsService } from '../services/organizationsService';
import { integrityService } from '../services/integrityService';
import { remindersService } from '../services/remindersService';
import { categoriesService } from '../services/categoriesService';
import { attachmentsService } from '../services/attachmentsService';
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
});
