import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dashboardService } from '@/services/dashboardService';
import { agreementsService } from '@/services/agreementsService';
import { aiService } from '@/services/aiService';
import { isServiceReal } from '@/services/serviceMode';
import { queryKeys } from '@/lib/queryKeys';

export function useDebouncedValue<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/**
 * Fetches the authoritative total agreements count for the sidebar badge in real mode.
 * Returns null if unavailable or errored so the UI omits the badge rather than showing a fake 0.
 */
export function useSidebarAgreementsCount(params: {
  userId?: string | null;
  orgId?: string | null;
  isRealSession: boolean;
  demoCount: number;
}): number | null {
  const { userId, orgId, isRealSession, demoCount } = params;
  const shouldFetchReal = Boolean(isRealSession && orgId && dashboardService.isReal());

  const query = useQuery({
    queryKey: queryKeys.shell.agreementsCount(userId, orgId),
    queryFn: async () => {
      const stats = await dashboardService.getStats(orgId || undefined);
      return typeof stats?.total === 'number' ? stats.total : null;
    },
    enabled: shouldFetchReal,
    staleTime: 60_000,
    retry: 1,
  });

  if (!isRealSession) return demoCount;
  if (!shouldFetchReal || query.isError || query.isLoading) return null;
  return typeof query.data === 'number' ? query.data : null;
}

/**
 * Fetches organization AI enabled state so the AI indicator is accurate
 * instead of showing a hardcoded "NEW" badge when disabled.
 */
export function useOrgAiEnabled(params: {
  userId?: string | null;
  orgId?: string | null;
  isRealSession: boolean;
}): boolean {
  const { userId, orgId, isRealSession } = params;
  const enabled = Boolean(isRealSession && orgId && isServiceReal('ai'));

  const query = useQuery({
    queryKey: queryKeys.shell.aiSettings(userId, orgId),
    queryFn: async () => {
      const settings = await aiService.getOrgAiSettings(orgId!);
      return Boolean(settings?.aiEnabled);
    },
    enabled,
    staleTime: 120_000,
    retry: false,
  });

  return Boolean(enabled && query.data);
}

export interface CommandAgreementResult {
  id: string;
  title: string;
  referenceNumber: string;
  status: string;
  subtitle: string;
}

/**
 * Debounced agreement search for the global Ctrl/Cmd+K Command Palette.
 * Queries real API in real mode; filters local mock agreements strictly in demo mode.
 */
export function useCommandAgreementSearch(params: {
  userId?: string | null | undefined;
  orgId?: string | null | undefined;
  isRealSession: boolean;
  query: string;
  open: boolean;
  demoAgreements: any[];
}) {
  const { userId, orgId, isRealSession, query, open, demoAgreements } = params;
  const debouncedQuery = useDebouncedValue(query.trim(), 220);
  const useRealApi = Boolean(open && isRealSession && orgId && agreementsService.isReal());

  const remoteQuery = useQuery({
    queryKey: queryKeys.shell.commandSearch(userId, orgId, debouncedQuery),
    queryFn: async (): Promise<CommandAgreementResult[]> => {
      const res = await agreementsService.getAgreements(
        {
          page: 1,
          limit: 6,
          ...(debouncedQuery ? { q: debouncedQuery } : {}),
          sortBy: 'createdAt',
          sortOrder: 'desc',
        },
        orgId || undefined,
      );
      return (res.data || []).map((ag) => {
        const counterparty =
          ag.parties?.find((p) => p.partyType === 'COUNTERPARTY')?.name ||
          ag.parties?.[0]?.name ||
          ag.category?.name ||
          'Agreement';
        return {
          id: ag.id,
          title: ag.title,
          referenceNumber: ag.referenceNumber || ag.id,
          status: ag.status,
          subtitle: `${ag.referenceNumber || ag.id} · ${counterparty}`,
        };
      });
    },
    enabled: useRealApi,
    staleTime: 30_000,
    retry: 1,
  });

  if (isRealSession && agreementsService.isReal()) {
    return {
      items: remoteQuery.data || [],
      isLoading: useRealApi && (remoteQuery.isLoading || remoteQuery.isFetching),
      isError: remoteQuery.isError,
      refetch: remoteQuery.refetch,
    };
  }

  const lowered = debouncedQuery.toLowerCase();
  const filtered = (demoAgreements || [])
    .filter(
      (a) =>
        a.org === orgId &&
        (!lowered ||
          String(a.title || '').toLowerCase().includes(lowered) ||
          String(a.id || '').toLowerCase().includes(lowered) ||
          String(a.client || '').toLowerCase().includes(lowered)),
    )
    .slice(0, 6)
    .map((a) => ({
      id: a.id,
      title: a.title,
      referenceNumber: a.id,
      status: a.status,
      subtitle: `${a.id} · ${a.client || a.category || 'Demo agreement'}`,
    }));

  return {
    items: filtered,
    isLoading: false,
    isError: false,
    refetch: () => Promise.resolve(),
  };
}
