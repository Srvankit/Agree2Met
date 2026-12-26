import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Detail } from '@/pages/Detail';
import { Settings } from '@/pages/Settings';
import { Account } from '@/pages/Account';
import { Team } from '@/pages/Team';
import { Notifications } from '@/pages/Notifications';
import { Deadlines } from '@/pages/Deadlines';
import { AI } from '@/pages/AI';
import { agreementsService } from '@/services/agreementsService';
import { organizationsService } from '@/services/organizationsService';
import { notificationsService } from '@/services/notificationsService';
import { remindersService } from '@/services/remindersService';
import { dashboardService } from '@/services/dashboardService';
import { userService } from '@/services/userService';
import { authService } from '@/services/authService';
import { aiService } from '@/services/aiService';
import * as serviceMode from '@/services/serviceMode';
import { ApiError } from '@/services/api';

const mockNavigate = vi.fn();
const mockToast = vi.fn();
const mockUpdate = vi.fn();
let mockWs: any = {};

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<any>('@tanstack/react-router');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    Link: ({ children, to, ...props }: any) => (
      <a href={typeof to === 'string' ? to : '#'} {...props}>
        {children}
      </a>
    ),
  };
});

vi.mock('@/context/Workspace', () => ({
  useWorkspace: () => mockWs,
}));

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('UI Phase 8 — Error Mapping, Persistence Honesty & Remaining Feature Pages', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('VITE_APP_MODE', 'real');
    localStorage.clear();
    mockNavigate.mockClear();
    mockToast.mockClear();
    mockUpdate.mockClear();
    mockWs = {
      data: {
        org: 'org-1',
        organization: { 'org-1': 'Northwind Legal Ops' },
        profile: { name: 'Alex Morgan', email: 'alex@northwind.example' },
        preferences: {},
        notifications: [],
        conversations: [],
        agreements: [],
        team: [],
        demoRole: 'Owner',
      },
      user: { id: 'usr-1', email: 'alex@northwind.example', role: 'OWNER', name: 'Alex Morgan' },
      profile: { display_name: 'Alex Morgan', avatar_url: '' },
      setProfile: vi.fn(),
      update: mockUpdate,
      toast: mockToast,
      theme: 'light',
      setTheme: vi.fn(),
      reset: vi.fn(),
      logout: vi.fn(),
      editAgreement: vi.fn(),
      aiLaunchRequest: null,
      clearAiLaunchRequest: vi.fn(),
      setPendingAiClause: vi.fn(),
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    aiService.clearCache();
  });

  it('Detail maps 404, 403, 500, and network error statuses to distinct accurate titles', async () => {
    vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(true);
    vi.spyOn(agreementsService, 'getVersions').mockResolvedValue([]);
    vi.spyOn(agreementsService, 'getAgreementById')
      .mockRejectedValueOnce(new ApiError('Not found', 404, 'NOT_FOUND'))
      .mockRejectedValueOnce(new ApiError('Forbidden', 403, 'FORBIDDEN'))
      .mockRejectedValueOnce(new ApiError('Internal crash', 500, 'INTERNAL_ERROR'))
      .mockRejectedValueOnce(new ApiError('Failed to fetch', 0, 'NETWORK_ERROR'));

    const v1 = wrap(<Detail id="ag-404" />);
    await waitFor(() => expect(screen.getByText('Agreement not found')).toBeInTheDocument());
    v1.unmount();

    const v2 = wrap(<Detail id="ag-403" />);
    await waitFor(() => expect(screen.getByText('Access restricted')).toBeInTheDocument());
    v2.unmount();

    const v3 = wrap(<Detail id="ag-500" />);
    await waitFor(() => expect(screen.getByText('Temporary server error')).toBeInTheDocument());
    expect(screen.queryByText('Agreement not found')).not.toBeInTheDocument();
    v3.unmount();

    wrap(<Detail id="ag-net" />);
    await waitFor(() => expect(screen.getByText('Connection error')).toBeInTheDocument());
  });

  it('Settings Organization tab renders org name read-only with no fake Save button in real mode', async () => {
    vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(true);
    vi.spyOn(remindersService, 'getOrgDefaults').mockResolvedValue({
      organizationId: 'org-1',
      enabled: true,
      signingReminderDays: [2, 5],
      expirationReminderDays: [7, 3],
      maxDailyPerSigner: 2,
      defaultSendHour: 9,
      updatedAt: null,
    });
    vi.spyOn(aiService, 'getOrgAiSettings').mockResolvedValue({
      organizationId: 'org-1',
      aiEnabled: false,
      providerConfigured: false,
      enabledBy: null,
      enabledAt: null,
      dataNoticeVersion: 'v1',
      disclaimer: 'Info',
      privacyNotice: 'Redacted',
      limits: { userPerHour: 20, orgPerDay: 200, maxInputChars: 60000 },
    });

    wrap(<Settings />);
    fireEvent.click(screen.getByRole('button', { name: 'Organization' }));

    const orgInput = await screen.findByLabelText('Organization name');
    expect(orgInput).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: /Save organization/i })).not.toBeInTheDocument();
    expect(screen.getByText(/read-only until a backend update endpoint is added/i)).toBeInTheDocument();
  });

  it('Account does not write profile changes to demo store in real mode', async () => {
    vi.spyOn(serviceMode, 'isRealMode').mockReturnValue(true);
    vi.spyOn(authService, 'getSessions').mockResolvedValue({ sessions: [] } as any);
    vi.spyOn(userService, 'getProfile').mockResolvedValue({
      user: { id: 'usr-1', email: 'alex@northwind.example', isEmailVerified: true },
      profile: { displayName: 'Alex Morgan', firstName: 'Alex', lastName: 'Morgan', avatarUrl: '' },
    });
    const updateSpy = vi.spyOn(userService, 'updateProfile').mockResolvedValue({} as any);

    wrap(<Account />);
    const input = await screen.findByLabelText('Display name');
    fireEvent.change(input, { target: { value: 'Alex M. Updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));

    await waitFor(() =>
      expect(updateSpy).toHaveBeenCalledWith({
        displayName: 'Alex M. Updated',
        firstName: 'Alex',
        lastName: 'M. Updated',
      }),
    );
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('Team wires resend/revoke invitation actions for OWNER/ADMIN and hides them for VIEWER', async () => {
    vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(true);
    vi.spyOn(organizationsService, 'getMembers').mockResolvedValue({
      members: [
        { id: 'm-1', name: 'Alex Morgan', email: 'alex@northwind.example', role: 'OWNER' },
        { id: 'm-2', name: 'Sam Rivera', email: 'sam@northwind.example', role: 'MEMBER' },
      ],
      invitations: [{ id: 'inv-1', email: 'newbie@northwind.example', role: 'VIEWER', expiresAt: '2027-01-10T00:00:00Z' }],
    });
    const resendSpy = vi.spyOn(organizationsService, 'resendInvitation').mockResolvedValue({} as any);
    const revokeSpy = vi.spyOn(organizationsService, 'revokeInvitation').mockResolvedValue({} as any);

    const view = wrap(<Team />);
    await waitFor(() => expect(screen.getByText('newbie@northwind.example')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Resend' }));
    await waitFor(() => expect(resendSpy).toHaveBeenCalledWith('org-1', 'inv-1'));

    fireEvent.click(screen.getByLabelText('Revoke invitation for newbie@northwind.example'));
    fireEvent.click(screen.getByRole('button', { name: 'Revoke invitation' }));
    await waitFor(() => expect(revokeSpy).toHaveBeenCalledWith('org-1', 'inv-1'));
    view.unmount();

    mockWs = { ...mockWs, user: { ...mockWs.user, role: 'VIEWER' } };
    wrap(<Team />);
    await waitFor(() => expect(screen.getByText('newbie@northwind.example')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Invite member/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Resend' })).not.toBeInTheDocument();
  });

  it('Notifications ignores unsafe external linkPath values', async () => {
    vi.spyOn(notificationsService, 'isReal').mockReturnValue(true);
    vi.spyOn(notificationsService, 'list').mockResolvedValue({
      items: [
        {
          id: 'n-evil',
          organizationId: 'org-1',
          userId: 'usr-1',
          agreementId: null,
          eventType: 'AGREEMENT_SIGNED',
          title: 'External attempt',
          body: 'Should not render link',
          linkPath: '//evil.example/phish',
          isRead: false,
          readAt: null,
          createdAt: new Date().toISOString(),
        },
      ],
      hasMore: false,
      nextCursor: null,
      unreadCount: 1,
    });

    wrap(<Notifications />);
    await waitFor(() => expect(screen.getByText('External attempt')).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: 'External attempt' })).not.toBeInTheDocument();
  });

  it('Deadlines filters Expirations vs Reminders cleanly', async () => {
    vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(true);
    vi.spyOn(remindersService, 'isReal').mockReturnValue(true);
    vi.spyOn(dashboardService, 'getDeadlines').mockResolvedValue([
      { id: 'ag-1', title: 'MSA Renewal', referenceNumber: 'A2M-1', expirationDate: '2026-12-28', status: 'AWAITING_SIGNATURES' },
    ] as any);
    vi.spyOn(remindersService, 'listOrgReminders').mockResolvedValue([
      {
        id: 'rem-1',
        organizationId: 'org-1',
        agreementId: 'ag-1',
        agreementPartyId: 'p-1',
        recipientType: 'SIGNER',
        recipientEmail: 's@example.com',
        recipientName: 'Signer',
        reminderType: 'SIGNING_NUDGE',
        isAuto: true,
        scheduledFor: '2026-12-25T09:00:00Z',
        status: 'PENDING',
        attemptCount: 0,
        sentAt: null,
        cancelledAt: null,
        lastError: null,
        message: null,
        agreement: { id: 'ag-1', title: 'MSA Renewal', referenceNumber: 'A2M-1', status: 'AWAITING_SIGNATURES', expirationDate: '2026-12-28' },
      },
    ]);

    wrap(<Deadlines />);
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    await waitFor(() => expect(screen.getByText('MSA Renewal')).toBeInTheDocument());
    expect(screen.getByText('MSA Renewal (Signer)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reminders' }));
    expect(screen.queryByText('MSA Renewal')).not.toBeInTheDocument();
    expect(screen.getByText('MSA Renewal (Signer)')).toBeInTheDocument();
  });

  it('AI suggested prompt populates composer without auto-submitting', async () => {
    vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(true);
    const runSpy = vi.spyOn(aiService, 'runMode').mockResolvedValue({} as any);
    vi.spyOn(agreementsService, 'getAgreements').mockResolvedValue({ agreements: [] } as any);
    vi.spyOn(aiService, 'listConversations').mockResolvedValue({ items: [], hasMore: false, nextCursor: null });
    vi.spyOn(aiService, 'getOrgAiSettings').mockResolvedValue({
      organizationId: 'org-1',
      aiEnabled: true,
      providerConfigured: true,
      enabledBy: 'usr-1',
      enabledAt: '2026-12-01T00:00:00Z',
      dataNoticeVersion: 'v1',
      disclaimer: 'Review outputs.',
      privacyNotice: 'Redacted.',
      limits: { userPerHour: 20, orgPerDay: 200, maxInputChars: 60000 },
    });

    wrap(<AI />);
    const chip = await screen.findByRole('button', { name: 'Draft a limitation of liability clause' });
    fireEvent.click(chip);

    expect(screen.getByLabelText('Message AI assistant')).toHaveValue('Draft a limitation of liability clause');
    expect(runSpy).not.toHaveBeenCalled();
  });
});
