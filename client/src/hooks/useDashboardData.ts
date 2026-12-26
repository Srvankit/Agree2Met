import { useQuery } from '@tanstack/react-query';
import {
  dashboardService,
  type ActivityFeedItem,
  type DashboardStatsData,
  type DeadlineItem,
} from '@/services/dashboardService';
import { analyticsService, type AnalyticsOverviewData } from '@/services/analyticsService';
import { queryKeys } from '@/lib/queryKeys';
import {
  buildAnalyticsQueryParams,
  type AnalyticsGranularity,
  type AnalyticsRangeKey,
} from '@/lib/analyticsHelpers';

export interface DashboardQueryContext {
  userId?: string | null;
  orgId?: string | null;
  enabled: boolean;
}

export function useDashboardStatsQuery({ userId, orgId, enabled }: DashboardQueryContext) {
  return useQuery<DashboardStatsData>({
    queryKey: queryKeys.dashboard.stats(userId, orgId),
    queryFn: () => dashboardService.getStats(orgId || undefined),
    enabled: Boolean(enabled && orgId),
    staleTime: 60_000,
  });
}

export function useDashboardDeadlinesQuery(
  { userId, orgId, enabled }: DashboardQueryContext,
  days = 30,
) {
  return useQuery<DeadlineItem[]>({
    queryKey: queryKeys.dashboard.deadlines(userId, orgId, days),
    queryFn: () => dashboardService.getDeadlines(days, orgId || undefined),
    enabled: Boolean(enabled && orgId),
    staleTime: 60_000,
  });
}

export function useDashboardRecentQuery(
  { userId, orgId, enabled }: DashboardQueryContext,
  limit = 6,
) {
  return useQuery<any[]>({
    queryKey: queryKeys.dashboard.recent(userId, orgId, limit),
    queryFn: () => dashboardService.getRecent(limit, orgId || undefined),
    enabled: Boolean(enabled && orgId),
    staleTime: 30_000,
  });
}

export function useDashboardActivityQuery(
  { userId, orgId, enabled }: DashboardQueryContext,
  limit = 8,
) {
  return useQuery<{ data: ActivityFeedItem[]; total: number }>({
    queryKey: queryKeys.dashboard.activity(userId, orgId, limit),
    queryFn: () => dashboardService.getActivity(1, limit, orgId || undefined),
    enabled: Boolean(enabled && orgId),
    staleTime: 30_000,
  });
}

export function useAnalyticsOverviewQuery(
  { userId, orgId, enabled }: DashboardQueryContext,
  rangeKey: AnalyticsRangeKey,
  granularityOverride?: AnalyticsGranularity,
) {
  const params = buildAnalyticsQueryParams(rangeKey, granularityOverride);
  // Keep query key stable to minute granularity so re-renders within the same minute share cache
  const stableFrom = params.from.slice(0, 16);
  const stableTo = params.to.slice(0, 16);

  return useQuery<AnalyticsOverviewData>({
    queryKey: queryKeys.analytics.overview(userId, orgId, {
      from: stableFrom,
      to: stableTo,
      granularity: params.granularity,
      timezone: params.timezone,
    }),
    queryFn: () => analyticsService.getOverview(params, orgId || undefined),
    enabled: Boolean(enabled && orgId),
    staleTime: 60_000,
  });
}
