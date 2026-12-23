import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import {
  ConfirmDialog,
  StatusBadge,
  ErrorState,
  EmptyState,
  Breadcrumbs,
  PaginationBar,
  DataTable,
} from '@/components/shared';
import { getNextToggledTheme, resolveTheme } from '@/lib/theme';
import { queryKeys } from '@/lib/queryKeys';
import { dashboardService } from '@/services/dashboardService';
import { agreementsService } from '@/services/agreementsService';
import { notificationsService } from '@/services/notificationsService';
import { aiService } from '@/services/aiService';

const mockNavigate = vi.fn();
const mockSetTheme = vi.fn();
const mockSwitchOrg = vi.fn();
const mockLogout = vi.fn();

let mockTheme = 'system';
let mockPathname = '/app';
const mockUser: any = {
  id: 'usr-real-1',
  name: 'Alex Morgan',
  email: 'alex@acme.example',
  role: 'OWNER',
  organizations: [
    { id: 'org-1', name: 'Acme Corporation', role: 'OWNER' },
    { id: 'org-2', name: 'Globex Corp', role: 'MEMBER' },
  ],
};
let mockOrg = 'org-1';

vi.mock('@/pages/AI', () => ({
  AI: () => <div data-testid="mock-ai-drawer">AI Drawer</div>,
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: any) => (
    <a href={typeof to === 'string' ? to : '#'} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => mockNavigate,
  useRouterState: ({ select }: any) => (select ? select({ location: { pathname: mockPathname } }) : mockPathname),
}));

vi.mock('@/context/Workspace', () => ({
  useWorkspace: () => ({
    data: {
      org: mockOrg,
      organization: { 'org-1': 'Acme Corporation', 'org-2': 'Globex Corp' },
      profile: { name: 'Alex Morgan', email: 'alex@acme.example' },
      notifications: [],
      agreements: [],
      demoRole: 'Owner',
    },
    update: vi.fn(),
    theme: mockTheme,
    setTheme: mockSetTheme,
    user: mockUser,
    profile: { display_name: 'Alex Morgan', avatar_url: '' },
    logout: mockLogout,
    switchOrg: mockSwitchOrg,
    aiDrawerOpen: false,
    setAiDrawerOpen: vi.fn(),
  }),
}));

describe('UI Phase 2 — AppShell, Theme, Query Keys & Unified Components', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_APP_MODE', 'real');
    mockTheme = 'system';
    mockPathname = '/app';
    mockOrg = 'org-1';
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('dark'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    vi.spyOn(notificationsService, 'isReal').mockReturnValue(true);
    vi.spyOn(notificationsService, 'pollUnreadCount').mockResolvedValue({
      unreadCount: 2,
      notModified: false,
    });
    vi.spyOn(dashboardService, 'isReal').mockReturnValue(true);
    vi.spyOn(dashboardService, 'getStats').mockResolvedValue({
      total: 42,
      completed: 18,
      running: 10,
      pendingSignatures: 8,
      expired: 2,
      completionRate: 75,
      avgTurnaroundHours: 24,
      deltas: {
        total: 0,
        completed: 0,
        running: 0,
        pendingSignatures: 0,
        expired: 0,
        completionRate: 0,
        avgTurnaroundHours: 0,
      },
    });
    vi.spyOn(agreementsService, 'isReal').mockReturnValue(true);
    vi.spyOn(agreementsService, 'getAgreements').mockResolvedValue({
      data: [
        {
          id: 'agr-99',
          referenceNumber: 'ACM-2026-099',
          title: 'Master Services Agreement — Stark',
          status: 'AWAITING_SIGNATURES',
          category: { id: 'c1', name: 'MSA', slug: 'msa', iconName: 'FileText' },
          parties: [{ name: 'Stark Industries', email: 'legal@stark.example', role: 'SIGNER', partyType: 'COUNTERPARTY' }],
          totalSignersCount: 2,
          completedSignersCount: 1,
          createdAt: new Date().toISOString(),
        },
      ],
      meta: { total: 1, page: 1, limit: 6, totalPages: 1 },
    });
    vi.spyOn(aiService, 'getOrgAiSettings').mockResolvedValue({
      organizationId: 'org-1',
      aiEnabled: false,
      enabledBy: null,
      enabledAt: null,
      dataNoticeVersion: 'v1',
      disclaimer: '',
      privacyNotice: '',
      limits: { userPerHour: 20, orgPerDay: 200, maxInputChars: 60000 },
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('theme helpers correctly resolve and toggle from system dark preference', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    // Crucial regression fix: system + OS dark toggles to light (not dark!)
    expect(getNextToggledTheme('system', true)).toBe('light');
    expect(getNextToggledTheme('system', false)).toBe('dark');
    expect(getNextToggledTheme('dark', false)).toBe('light');
    expect(getNextToggledTheme('light', true)).toBe('dark');
  });

  it('query keys isolate shell cache entries across users and organizations', () => {
    const k1 = queryKeys.shell.agreementsCount('u1', 'org-1');
    const k2 = queryKeys.shell.agreementsCount('u1', 'org-2');
    const k3 = queryKeys.shell.agreementsCount('u2', 'org-1');
    expect(k1).not.toEqual(k2);
    expect(k1).not.toEqual(k3);
  });

  it('renders real-mode sidebar agreements count from API and links My Account', async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <AppShell>
          <div>Main Body</div>
        </AppShell>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('42')).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /My Account/i })).toBeInTheDocument();
    expect(screen.queryByText('NEW')).not.toBeInTheDocument();
    expect(screen.queryByText('Pro workspace')).not.toBeInTheDocument();
  });

  it('omits sidebar agreements count badge when stats API fails (never displays fake 0)', async () => {
    vi.spyOn(dashboardService, 'getStats').mockRejectedValue(new Error('Network down'));

    render(
      <QueryClientProvider client={queryClient}>
        <AppShell>
          <div>Main Body</div>
        </AppShell>
      </QueryClientProvider>,
    );

    await act(async () => {
      await Promise.resolve();
    });
    const agreementsLink = screen.getByRole('link', { name: /^Agreements$/i });
    expect(agreementsLink.textContent).not.toContain('0');
  });

  it('switches workspace via accessible Workspace select using real memberships', () => {
    render(
      <QueryClientProvider client={queryClient}>
        <AppShell>
          <div>Body</div>
        </AppShell>
      </QueryClientProvider>,
    );

    const select = screen.getByLabelText('Workspace', { exact: true });
    expect(select).toHaveValue('org-1');
    fireEvent.change(select, { target: { value: 'org-2' } });
    expect(mockSwitchOrg).toHaveBeenCalledWith('org-2');
  });

  it('opens global Command Palette with Ctrl+K and searches real agreements', async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <AppShell>
          <div>Body</div>
        </AppShell>
      </QueryClientProvider>,
    );

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Search agreements, pages, or actions/i)).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText('Master Services Agreement — Stark')).toBeInTheDocument();
    });
    expect(agreementsService.getAgreements).toHaveBeenCalled();
  });

  it('toggles theme from system dark directly to light via topbar button', () => {
    render(
      <QueryClientProvider client={queryClient}>
        <AppShell>
          <div>Body</div>
        </AppShell>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }));
    expect(mockSetTheme).toHaveBeenCalledWith('light');
  });

  it('hides duplicate New Agreement CTA when already on /app/new', () => {
    mockPathname = '/app/new';
    render(
      <QueryClientProvider client={queryClient}>
        <AppShell>
          <div>Wizard</div>
        </AppShell>
      </QueryClientProvider>,
    );

    expect(screen.queryByRole('button', { name: 'New Agreement' })).not.toBeInTheDocument();
  });

  it('ConfirmDialog renders accessible AlertDialog, enforces typed phrase, and calls onConfirm', async () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <ConfirmDialog
        open={true}
        onOpenChange={onOpenChange}
        title="Delete record?"
        description="This action cannot be undone."
        confirmLabel="Delete now"
        variant="destructive"
        confirmText="DELETE"
        onConfirm={onConfirm}
      />,
    );

    const confirmBtn = screen.getByRole('button', { name: 'Delete now' });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Type "DELETE" to confirm/i), {
      target: { value: 'DELETE' },
    });
    expect(confirmBtn).not.toBeDisabled();

    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });
  });

  it('renders StatusBadge, Breadcrumbs, PaginationBar, ErrorState, EmptyState, and DataTable cleanly', () => {
    const onRetry = vi.fn();
    const onPageChange = vi.fn();

    render(
      <div>
        <StatusBadge status="CLEAN" />
        <StatusBadge status="READY" />
        <StatusBadge status="AWAITING_SIGNATURES" />
        <Breadcrumbs items={[{ label: 'Workspace', to: '/app' }, { label: 'Documents' }]} />
        <PaginationBar page={2} totalPages={5} totalItems={50} onPageChange={onPageChange} />
        <ErrorState message="Request timed out" code="TIMEOUT" onRetry={onRetry} />
        <EmptyState title="Nothing here yet" description="Create your first item." />
        <DataTable
          rows={[{ id: '1', name: 'NDA Alpha' }]}
          rowKey={(r) => r.id}
          columns={[{ key: 'name', header: 'Name', render: (r) => r.name }]}
        />
      </div>,
    );

    expect(screen.getByText('Clean')).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('Awaiting Signatures')).toBeInTheDocument();
    expect(screen.getByText('Documents')).toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
    expect(screen.getByText('NDA Alpha')).toBeInTheDocument();
  });
});
