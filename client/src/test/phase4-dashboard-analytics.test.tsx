import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { ReactNode } from 'react';
import { Dashboard } from '@/pages/Dashboard';
import { Analytics } from '@/pages/Analytics';
import { StatusDistributionChart } from '@/components/dashboard/StatusDistributionChart';
import {
  buildAnalyticsQueryParams,
  extractDraftCount,
  formatDeltaPercent,
  formatDurationHours,
  formatRelativeDays,
} from '@/lib/analyticsHelpers';
import { queryKeys } from '@/lib/queryKeys';
import { dashboardService } from '@/services/dashboardService';
import { analyticsService } from '@/services/analyticsService';
import * as serviceMode from '@/services/serviceMode';

const mockUseWorkspace = vi.fn();

vi.mock('@/context/Workspace', () => ({
  useWorkspace: () => mockUseWorkspace(),
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className, 'aria-label': ariaLabel }: any) => (
    <a href={typeof to === 'string' ? to : '#'} className={className} aria-label={ariaLabel}>
      {children}
    </a>
  ),
}));

// Recharts ResizeObserver mock for jsdom
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (typeof globalThis.ResizeObserver === 'undefined') {
  (globalThis as any).ResizeObserver = ResizeObserverMock;
}

function renderWithClient(ui: ReactNode, queryClient?: QueryClient) {
  const client =
    queryClient ||
    new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
      },
    });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <TooltipProvider>{ui}</TooltipProvider>
      </QueryClientProvider>,
    ),
  };
}

const realOverviewFixture = {
  summary: { totalCreated: 18, totalCompleted: 10, totalValue: 95000, completionRate: 76.9 },
  timeSeries: [
    { period: '2026-11-01', created: 8, completed: 4 },
    { period: '2026-12-01', created: 10, completed: 6 },
  ],
  statusDistribution: [
    { status: 'COMPLETED', count: 10, percentage: 55.6 },
    { status: 'AWAITING_SIGNATURES', count: 4, percentage: 22.2 },
    { status: 'DRAFT', count: 3, percentage: 16.7 },
    { status: 'EXPIRED', count: 1, percentage: 5.6 },
  ],
  categoryDistribution: [
    {
      categoryId: 'cat-1',
      categoryName: 'Master Services Agreement',
      categorySlug: 'msa',
      iconName: 'FileText',
      count: 12,
      totalValue: 75000,
    },
  ],
  turnaroundMetrics: {
    avgTurnaroundHours: 29.5,
    medianTurnaroundHours: 21.0,
    minTurnaroundHours: 3.5,
    maxTurnaroundHours: 74.0,
  },
  signerMetrics: {
    avgSignerResponseHours: 11.2,
  },
};

describe('UI Phase 4 — Dashboard & Analytics Real-Data Architecture', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockUseWorkspace.mockReturnValue({
      user: { id: 'usr-1', name: 'Priya Sharma', email: 'priya@acme.io', role: 'OWNER' },
      profile: { display_name: 'Priya Sharma' },
      data: {
        org: 'org-acme',
        orgName: 'Acme Corp',
        demoRole: 'Owner',
        agreements: [],
        notifications: [],
        categories: [],
      },
      toast: vi.fn(),
      setAiDrawerOpen: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('Pure analytics helpers & query key isolation', () => {
    it('scopes dashboard and analytics keys strictly by userId and orgId', () => {
      const k1 = queryKeys.dashboard.stats('usr-1', 'org-a');
      const k2 = queryKeys.dashboard.stats('usr-2', 'org-a');
      const k3 = queryKeys.dashboard.stats('usr-1', 'org-b');
      expect(k1).not.toEqual(k2);
      expect(k1).not.toEqual(k3);
      // Sidebar badge and Dashboard stats share the exact same authoritative cache key
      expect(queryKeys.shell.agreementsCount('usr-1', 'org-a')).toEqual(k1);
    });

    it('builds valid ISO offset query parameters and safe formatting helpers', () => {
      const fixedNow = new Date('2026-12-24T00:00:00.000Z');
      const params = buildAnalyticsQueryParams('30d', undefined, fixedNow);
      expect(params.granularity).toBe('day');
      expect(params.to).toBe('2026-12-24T00:00:00.000Z');
      expect(params.from).toBe('2026-11-24T00:00:00.000Z');

      expect(extractDraftCount(realOverviewFixture.statusDistribution)).toBe(3);
      expect(extractDraftCount(undefined)).toBeNull();
      expect(formatDeltaPercent(12.5)).toBe('+12.5% vs prior month');
      expect(formatDeltaPercent(undefined)).toBeNull();
      expect(formatDurationHours(0, false)).toBe('—');
      expect(formatDurationHours(50.5, true)).toBe('2d 3h');
      expect(formatRelativeDays(0)).toBe('Due today');
      expect(formatRelativeDays(-2)).toBe('2 days overdue');
      expect(formatRelativeDays(5)).toBe('5 days left');
    });
  });

  describe('Real-mode Dashboard & partial failure isolation', () => {
    beforeEach(() => {
      vi.spyOn(serviceMode, 'isServiceReal').mockImplementation(
        (svc) => svc === 'dashboard' || svc === 'analytics',
      );
    });

    it('renders live backend metrics and recent agreements without hardcoded $25k or 2026-12-31', async () => {
      vi.spyOn(dashboardService, 'getStats').mockResolvedValueOnce({
        total: 18,
        completed: 10,
        running: 4,
        pendingSignatures: 4,
        expired: 1,
        completionRate: 76.9,
        avgTurnaroundHours: 29.5,
        deltas: {
          total: 20,
          completed: 10,
          running: 5,
          pendingSignatures: -10,
          expired: 0,
          completionRate: 4.2,
          avgTurnaroundHours: -3.1,
        },
      });
      vi.spyOn(dashboardService, 'getDeadlines').mockResolvedValueOnce([
        {
          id: 'agr-deadline-1',
          referenceNumber: 'ACM-2026-009',
          title: 'Vendor Security Addendum',
          status: 'AWAITING_SIGNATURES',
          expirationDate: '2026-12-28',
          categoryName: 'MSA',
          categorySlug: 'msa',
          daysRemaining: 4,
        },
      ]);
      vi.spyOn(dashboardService, 'getRecent').mockResolvedValueOnce([
        {
          id: 'agr-1',
          referenceNumber: 'ACM-2026-018',
          title: 'Northwind Retainer',
          status: 'AWAITING_SIGNATURES',
          category: { name: 'Retainer' },
          parties: [{ name: 'Jordan Lee', email: 'jordan@northwind.io' }],
          totalSignersCount: 2,
          completedSignersCount: 1,
          createdAt: '2026-12-20T10:00:00.000Z',
          expirationDate: null,
        },
      ]);
      vi.spyOn(dashboardService, 'getActivity').mockResolvedValueOnce({
        data: [
          {
            id: 'act-1',
            action: 'AGREEMENT_CREATED',
            summary: 'Priya Sharma created Northwind Retainer',
            actor: { id: 'usr-1', name: 'Priya Sharma' },
            createdAt: '2026-12-20T10:00:00.000Z',
          },
        ],
        total: 1,
      });
      vi.spyOn(analyticsService, 'getOverview').mockResolvedValueOnce(realOverviewFixture);

      renderWithClient(<Dashboard />);

      expect((await screen.findAllByText('Northwind Retainer')).length).toBeGreaterThan(0);
      expect(screen.getByText('1 / 2')).toBeInTheDocument();
      expect(screen.getByText('Vendor Security Addendum')).toBeInTheDocument();
      expect(screen.getByText('Priya Sharma created Northwind Retainer')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Good morning, Priya/i);
      expect(screen.queryByText(/25,000/)).not.toBeInTheDocument();
      expect(screen.queryByText(/2026-12-31/)).not.toBeInTheDocument();
    });

    it('isolates widget errors without falling back to demo data or breaking healthy panels', async () => {
      vi.spyOn(dashboardService, 'getStats').mockRejectedValueOnce(new Error('Stats offline'));
      vi.spyOn(dashboardService, 'getDeadlines').mockResolvedValueOnce([]);
      vi.spyOn(dashboardService, 'getRecent').mockResolvedValueOnce([
        {
          id: 'agr-live',
          referenceNumber: 'ACM-LIVE-001',
          title: 'Live Survives Stats Outage',
          status: 'COMPLETED',
          category: { name: 'NDA' },
          parties: [],
          createdAt: '2026-12-22T09:00:00.000Z',
        },
      ]);
      vi.spyOn(dashboardService, 'getActivity').mockRejectedValueOnce(new Error('Activity offline'));
      vi.spyOn(analyticsService, 'getOverview').mockResolvedValueOnce(realOverviewFixture);

      renderWithClient(<Dashboard />);

      expect((await screen.findAllByText('Live Survives Stats Outage')).length).toBeGreaterThan(0);
      expect(await screen.findByText('Activity unavailable')).toBeInTheDocument();
      expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0);
      // NeedsAttentionPanel must NOT show false "All caught up" when /dashboard/stats fails
      expect(screen.queryByText('All caught up')).not.toBeInTheDocument();
      expect(screen.getByText(/Attention counts are temporarily unavailable/i)).toBeInTheDocument();
    });

    it('hides New agreement and Invite team actions for VIEWER role', async () => {
      mockUseWorkspace.mockReturnValue({
        user: { id: 'usr-v', name: 'Sam Viewer', email: 'sam@acme.io', role: 'VIEWER' },
        profile: { display_name: 'Sam Viewer' },
        data: { org: 'org-acme', orgName: 'Acme Corp', demoRole: 'Viewer', agreements: [], notifications: [] },
        toast: vi.fn(),
        setAiDrawerOpen: vi.fn(),
      });
      vi.spyOn(dashboardService, 'getStats').mockResolvedValueOnce({
        total: 0,
        completed: 0,
        running: 0,
        pendingSignatures: 0,
        expired: 0,
        completionRate: 0,
        avgTurnaroundHours: 0,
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
      vi.spyOn(dashboardService, 'getDeadlines').mockResolvedValueOnce([]);
      vi.spyOn(dashboardService, 'getRecent').mockResolvedValueOnce([]);
      vi.spyOn(dashboardService, 'getActivity').mockResolvedValueOnce({ data: [], total: 0 });
      vi.spyOn(analyticsService, 'getOverview').mockResolvedValueOnce({
        ...realOverviewFixture,
        summary: { totalCreated: 0, totalCompleted: 0, totalValue: 0, completionRate: 0 },
        timeSeries: [],
        statusDistribution: [],
        categoryDistribution: [],
      });

      renderWithClient(<Dashboard />);

      expect(await screen.findByText('All caught up')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /New agreement/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Invite team/i })).not.toBeInTheDocument();
    });
  });

  describe('Analytics page date range, real metrics & chart consistency', () => {
    it('reconciles StatusDistributionChart total strictly with sum of slices', () => {
      renderWithClient(
        <StatusDistributionChart data={realOverviewFixture.statusDistribution} />,
      );
      expect(screen.getByText(/across 18 total agreements/i)).toBeInTheDocument();
      expect(screen.getAllByText('Awaiting Signatures').length).toBeGreaterThan(0);
    });

    it('requests live analytics overview when date range changes and renders real turnaround stats', async () => {
      vi.spyOn(serviceMode, 'isServiceReal').mockImplementation((svc) => svc === 'analytics');
      const spy = vi.spyOn(analyticsService, 'getOverview').mockResolvedValue(realOverviewFixture);

      renderWithClient(<Analytics />);

      expect(await screen.findByText('Avg turnaround')).toBeInTheDocument();
      expect((await screen.findAllByText('1d 6h')).length).toBeGreaterThan(0);
      expect(screen.getByText('11.2h')).toBeInTheDocument();
      expect(screen.getByText('$95,000')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: '7d' }));
      await waitFor(() => {
        expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2);
      });
      const latestParams = spy.mock.calls[spy.mock.calls.length - 1]?.[0];
      expect(latestParams?.granularity).toBe('day');
    });

    it('omits synthetic 32.5h and fake $15k/agreement figures in demo mode', async () => {
      vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(false);
      mockUseWorkspace.mockReturnValue({
        user: { id: 'usr-demo', name: 'Alex Morgan', role: 'Owner' },
        profile: { display_name: 'Alex Morgan' },
        data: {
          org: 'studio',
          orgName: 'Studio Collective',
          demoRole: 'Owner',
          agreements: [
            { id: '1', org: 'studio', title: 'Demo MSA', category: 'MSA', status: 'Completed', value: 12000, created: '2026-11-10', archived: false },
          ],
          notifications: [],
        },
        toast: vi.fn(),
      });

      renderWithClient(<Analytics />);

      expect(await screen.findByText(/Demo mode omits synthetic timing figures/i)).toBeInTheDocument();
      expect(screen.queryByText(/32\.5h/)).not.toBeInTheDocument();
      expect(screen.queryByText(/\$15,000/)).not.toBeInTheDocument();
    });
  });
});
