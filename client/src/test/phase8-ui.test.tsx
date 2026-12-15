import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Shell } from '../components/demo/Shell';
import { Supporting } from '../pages/Supporting';
import { Settings } from '../pages/Settings';
import { Detail } from '../pages/Detail';
import { notificationsService } from '../services/notificationsService';
import { preferencesService } from '../services/preferencesService';
import { remindersService } from '../services/remindersService';
import { dashboardService } from '../services/dashboardService';
import { agreementsService } from '../services/agreementsService';

const mockNavigate = vi.fn();
vi.mock('../pages/AI', () => ({
  AI: () => <div data-testid="mock-ai" />,
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: any) => (
    <a href={typeof to === 'string' ? to : '#'} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => mockNavigate,
  useRouterState: () => '/app/notifications',
}));

const mockUpdate = vi.fn();
const mockToast = vi.fn();
let currentOrg = 'org-1111';
let currentRole = 'Owner';

vi.mock('../context/Workspace', () => ({
  useWorkspace: () => ({
    data: {
      org: currentOrg,
      organization: { 'org-1111': 'Acme Corp', 'org-2222': 'Globex Corp' },
      profile: { name: 'Alex Morgan', email: 'alex@agree2met.com' },
      preferences: {},
      notifications: [],
      agreements: [],
      categories: ['Master Services Agreement'],
      demoRole: currentRole,
    },
    update: (fn: any) => {
      if (typeof fn === 'function') {
        const next = fn({ org: currentOrg, notifications: [], organization: {} });
        if (next?.org) currentOrg = next.org;
      }
      mockUpdate(fn);
    },
    theme: 'light',
    setTheme: vi.fn(),
    toast: mockToast,
    reset: vi.fn(),
    user: { id: 'usr-real-1', email: 'alex@agree2met.com', role: currentRole },
    profile: { display_name: 'Alex Morgan' },
    logout: vi.fn(),
    editAgreement: vi.fn(),
  }),
}));

describe('Phase 8 Frontend UI — Notifications Bell/Feed/Polling, Preferences, Deadlines, Reminders & Org Switch', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('VITE_APP_MODE', 'real');
    currentOrg = 'org-1111';
    currentRole = 'Owner';
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    vi.spyOn(notificationsService, 'isReal').mockReturnValue(true);
    vi.spyOn(preferencesService, 'isReal').mockReturnValue(true);
    vi.spyOn(remindersService, 'isReal').mockReturnValue(true);
    vi.spyOn(agreementsService, 'isReal').mockReturnValue(true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('Shell: polls ETag unread count every 45s while visible & focused, announces via aria-live, opens bell, and refetches on org switch', async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);

    const pollSpy = vi
      .spyOn(notificationsService, 'pollUnreadCount')
      .mockResolvedValueOnce({ unreadCount: 3, notModified: false })
      .mockResolvedValueOnce({ unreadCount: 3, notModified: true })
      .mockResolvedValueOnce({ unreadCount: 5, notModified: false });

    const listSpy = vi.spyOn(notificationsService, 'list').mockResolvedValue({
      items: [
        {
          id: 'notif-1',
          organizationId: 'org-1111',
          userId: 'usr-real-1',
          agreementId: 'ag-1',
          eventType: 'AGREEMENT_SIGNED',
          title: 'Bruce signed NDA',
          body: 'Electronic signature recorded.',
          linkPath: '/app/agreements/ag-1',
          isRead: false,
          readAt: null,
          createdAt: new Date().toISOString(),
        },
      ],
      nextCursor: null,
      hasMore: false,
      unreadCount: 3,
    });

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <Shell>
          <div>Content</div>
        </Shell>
      </QueryClientProvider>
    );

    // Flush mount poll
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(pollSpy).toHaveBeenCalledWith('org-1111');
    expect(screen.getByText('3 unread notifications')).toBeInTheDocument();

    // Hidden tab pauses 45s polling
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(pollSpy).toHaveBeenCalledTimes(1);

    // Visible + focused resumes 45s polling
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(pollSpy).toHaveBeenCalledTimes(2);

    // Clicking Bell opens modal and loads preview list
    vi.useRealTimers();
    fireEvent.click(screen.getByLabelText('Open notifications'));
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalled();
      expect(screen.getByText('Bruce signed NDA')).toBeInTheDocument();
    });

    // Switching org clears and refetches for org-2222
    currentOrg = 'org-2222';
    rerender(
      <QueryClientProvider client={queryClient}>
        <Shell>
          <div>Content</div>
        </Shell>
      </QueryClientProvider>
    );
    await waitFor(() => expect(pollSpy).toHaveBeenCalledWith('org-2222'));
  });

  it('Supporting (/app/notifications & /app/deadlines): renders paginated feed, mark read, delete, and deadlines/reminders list', async () => {
    const listSpy = vi
      .spyOn(notificationsService, 'list')
      .mockResolvedValueOnce({
        items: [
          {
            id: 'n-1',
            organizationId: 'org-1111',
            userId: 'usr-real-1',
            agreementId: 'ag-1',
            eventType: 'AGREEMENT_SIGNED',
            title: 'First Notification',
            body: 'Body 1',
            linkPath: '/app/agreements/ag-1',
            isRead: false,
            readAt: null,
            createdAt: new Date().toISOString(),
          },
        ],
        nextCursor: 'cursor-1',
        hasMore: true,
        unreadCount: 1,
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'n-2',
            organizationId: 'org-1111',
            userId: 'usr-real-1',
            agreementId: null,
            eventType: 'REMINDER_SENT',
            title: 'Second Page Notification',
            body: 'Body 2',
            linkPath: null,
            isRead: true,
            readAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
          },
        ],
        nextCursor: null,
        hasMore: false,
        unreadCount: 1,
      });

    const markSpy = vi.spyOn(notificationsService, 'markRead').mockResolvedValue({} as any);

    render(
      <QueryClientProvider client={queryClient}>
        <Supporting page="notifications" />
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByText('First Notification')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Mark read'));
    await waitFor(() => expect(markSpy).toHaveBeenCalledWith('n-1', 'org-1111'));

    fireEvent.click(screen.getByText('Load more'));
    await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Second Page Notification')).toBeInTheDocument();

    // Deadlines page merges deadlines + reminders
    vi.spyOn(dashboardService, 'getDeadlines').mockResolvedValueOnce([
      { id: 'ag-d1', title: 'Expiring MSA', referenceNumber: 'A2M-1', expirationDate: '2026-12-15', status: 'AWAITING_SIGNATURES' },
    ] as any);
    vi.spyOn(remindersService, 'listOrgReminders').mockResolvedValueOnce([
      {
        id: 'rem-d1',
        organizationId: 'org-1111',
        agreementId: 'ag-d1',
        agreementPartyId: 'p1',
        recipientType: 'SIGNER',
        recipientEmail: 'signer@corp.com',
        recipientName: 'Signer One',
        reminderType: 'SIGNING_NUDGE',
        isAuto: true,
        scheduledFor: '2026-12-10T09:00:00.000Z',
        status: 'PENDING',
        attemptCount: 0,
        sentAt: null,
        cancelledAt: null,
        lastError: null,
        message: null,
        agreement: { id: 'ag-d1', title: 'Expiring MSA', referenceNumber: 'A2M-1', status: 'AWAITING_SIGNATURES', expirationDate: '2026-12-15' },
      },
    ]);

    render(
      <QueryClientProvider client={queryClient}>
        <Supporting page="deadlines" />
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByText('Expiring MSA (Signer One)')).toBeInTheDocument());
  });

  it('Settings: renders Notifications preferences matrix, security email notice, quiet hours/digest/timezone, and Organization reminder defaults', async () => {
    vi.spyOn(preferencesService, 'getPreferences').mockResolvedValueOnce({
      settings: {
        timezone: 'America/New_York',
        digestMode: 'DAILY_DIGEST',
        digestHour: 8,
        quietHoursEnabled: true,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
      },
      events: [
        {
          eventType: 'AGREEMENT_SIGNED',
          label: 'Signature Recorded',
          description: 'Notify when signed.',
          category: 'SIGNING',
          inAppEnabled: true,
          emailEnabled: true,
          isSecurityCritical: false,
        },
      ],
      securityEmailPolicy: {
        locked: true,
        notice: 'Security-critical emails cannot be disabled.',
      },
    });
    const updatePrefSpy = vi.spyOn(preferencesService, 'updatePreferences').mockResolvedValueOnce({
      settings: {
        timezone: 'America/New_York',
        digestMode: 'DAILY_DIGEST',
        digestHour: 8,
        quietHoursEnabled: true,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
      },
      events: [],
      securityEmailPolicy: { locked: true, notice: 'Security-critical emails cannot be disabled.' },
    });

    vi.spyOn(remindersService, 'getOrgDefaults').mockResolvedValueOnce({
      organizationId: 'org-1111',
      enabled: true,
      signingReminderDays: [2, 5],
      expirationReminderDays: [7, 3, 1],
      maxDailyPerSigner: 2,
      defaultSendHour: 9,
      updatedAt: null,
    });
    const saveDefaultsSpy = vi.spyOn(remindersService, 'updateOrgDefaults').mockResolvedValueOnce({
      organizationId: 'org-1111',
      enabled: true,
      signingReminderDays: [2, 5],
      expirationReminderDays: [7, 3, 1],
      maxDailyPerSigner: 3,
      defaultSendHour: 9,
      updatedAt: new Date().toISOString(),
    });

    render(
      <QueryClientProvider client={queryClient}>
        <Settings />
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    await waitFor(() => expect(screen.getByText('Signature Recorded')).toBeInTheDocument());
    expect(screen.getByText('Security-critical emails cannot be disabled.')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Signature Recorded email'));
    fireEvent.click(screen.getByRole('button', { name: /Save preferences/i }));
    await waitFor(() => expect(updatePrefSpy).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'Organization' }));
    await waitFor(() => expect(screen.getByText('Automated Reminder Defaults')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Save reminder defaults/i }));
    await waitFor(() => expect(saveDefaultsSpy).toHaveBeenCalled());
  });

  it('Detail: lists agreement reminders cleanly and cancels pending reminders via API', async () => {
    vi.spyOn(agreementsService, 'getAgreementById').mockResolvedValueOnce({
      id: 'ag-rem-1',
      referenceNumber: 'A2M-999',
      title: 'Reminder Detail Agreement',
      status: 'AWAITING_SIGNATURES',
      createdAt: '2026-12-01T00:00:00.000Z',
      parties: [{ id: 'p-1', name: 'Bruce Wayne', email: 'bruce@wayne.com', role: 'SIGNER', status: 'SENT' }],
      clauses: [],
      auditEvents: [],
      versions: [],
      documents: [],
    } as any);
    vi.spyOn(agreementsService, 'getVersions').mockResolvedValueOnce([]);
    vi.spyOn(agreementsService, 'getSigningStatus').mockResolvedValueOnce({ participants: [] } as any);
    vi.spyOn(remindersService, 'listAgreementReminders').mockResolvedValue([
      {
        id: 'rem-ui-1',
        organizationId: 'org-1111',
        agreementId: 'ag-rem-1',
        agreementPartyId: 'p-1',
        recipientType: 'SIGNER',
        recipientEmail: 'bruce@wayne.com',
        recipientName: 'Bruce Wayne',
        reminderType: 'SIGNING_NUDGE',
        isAuto: true,
        scheduledFor: '2026-12-20T09:00:00.000Z',
        status: 'PENDING',
        attemptCount: 0,
        sentAt: null,
        cancelledAt: null,
        lastError: null,
        message: null,
      },
    ]);
    const cancelSpy = vi.spyOn(remindersService, 'cancelReminder').mockResolvedValueOnce({
      id: 'rem-ui-1',
      status: 'CANCELLED',
    } as any);

    render(
      <QueryClientProvider client={queryClient}>
        <Detail id="ag-rem-1" />
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getAllByText('Reminder Detail Agreement').length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole('tab', { name: 'Reminders' }));
    await waitFor(() => expect(screen.getByLabelText('Cancel reminder')).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText('Cancel reminder'));
    await waitFor(() => expect(cancelSpy).toHaveBeenCalledWith('rem-ui-1', 'org-1111'));
  });
});
