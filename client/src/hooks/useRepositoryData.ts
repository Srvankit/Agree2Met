import { useQuery, keepPreviousData, type QueryClient } from '@tanstack/react-query';
import {
  agreementsService,
  type AgreementCategoryItem,
  type ListAgreementsParams,
} from '@/services/agreementsService';
import { documentsService } from '@/services/documentsService';
import {
  attachmentsService,
  type StorageUsageSummary,
  type UnifiedLibraryItem,
} from '@/services/attachmentsService';
import { queryKeys } from '@/lib/queryKeys';

/**
 * Invalidates all caches impacted by an agreement mutation
 * (repository list, archive, dashboard stats/recent/deadlines, analytics, sidebar count).
 */
export async function invalidateAgreementCaches(
  queryClient: QueryClient,
  orgId?: string | null,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.agreements.all(orgId) }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    queryClient.invalidateQueries({ queryKey: ['analytics'] }),
    queryClient.invalidateQueries({ queryKey: ['shell'] }),
  ]);
}

export async function invalidateDocumentCaches(
  queryClient: QueryClient,
  orgId?: string | null,
): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: queryKeys.documents.all(orgId) });
}

export function useAgreementCategoriesQuery(params: {
  orgId?: string | null;
  enabled: boolean;
}) {
  const { orgId, enabled } = params;
  return useQuery<AgreementCategoryItem[]>({
    queryKey: queryKeys.agreements.categories(orgId),
    queryFn: () => agreementsService.getCategories(orgId || undefined),
    enabled: Boolean(enabled && orgId),
    staleTime: 5 * 60_000,
  });
}

export function useAgreementsListQuery(params: {
  userId?: string | null;
  orgId?: string | null;
  enabled: boolean;
  queryParams: ListAgreementsParams;
}) {
  const { userId, orgId, enabled, queryParams } = params;
  return useQuery({
    queryKey: queryKeys.agreements.list(userId, orgId, queryParams as Record<string, unknown>),
    queryFn: () => agreementsService.getAgreements(queryParams, orgId || undefined),
    enabled: Boolean(enabled && orgId),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export interface LibraryQueryResult {
  items: UnifiedLibraryItem[];
  pagination: { total: number; page: number; limit: number; totalPages: number };
}

export function useDocumentsLibraryQuery(params: {
  userId?: string | null;
  orgId?: string | null;
  enabled: boolean;
  page: number;
  limit: number;
  kind: 'ALL' | 'PDF' | 'ATTACHMENT';
  status?: string | undefined;
  search?: string | undefined;
}) {
  const { userId, orgId, enabled, page, limit, kind, status, search } = params;
  const useUnified = attachmentsService.isLibraryReal();

  return useQuery<LibraryQueryResult>({
    queryKey: queryKeys.documents.library(userId, orgId, {
      page,
      limit,
      kind,
      status: status || '',
      search: search || '',
      unified: useUnified,
    }),
    queryFn: async (): Promise<LibraryQueryResult> => {
      if (useUnified) {
        return attachmentsService.listUnifiedLibrary(
          {
            page,
            limit,
            kind,
            ...(status ? { status } : {}),
            ...(search ? { search } : {}),
          },
          orgId || undefined,
        );
      }

      const res = await documentsService.listOrganizationDocuments(
        {
          page,
          limit,
          ...(status ? { status } : {}),
          ...(search ? { search } : {}),
        },
        orgId || undefined,
      );
      return {
        items: (res.documents || []).map((doc) => ({
          id: doc.id,
          kind: 'PDF' as const,
          agreementId: doc.agreementId || doc.agreement?.id || '',
          agreementTitle: doc.agreement?.title || 'Agreement Document',
          referenceNumber: doc.agreement?.referenceNumber || doc.agreementId || '',
          agreementStatus: doc.agreement?.status || 'DRAFT',
          filename: `${doc.agreement?.title || 'Agreement'}_v${doc.agreementVersion?.versionNumber || 1}.pdf`,
          documentType: doc.documentType || 'GENERATED_PDF',
          mimeType: 'application/pdf',
          status: doc.status,
          fileSizeBytes: doc.fileSizeBytes ?? null,
          sha256: doc.sha256 ?? null,
          pageCount: doc.pageCount ?? null,
          versionNumber: doc.agreementVersion?.versionNumber ?? null,
          createdAt: doc.createdAt,
        })),
        pagination: res.pagination,
      };
    },
    enabled: Boolean(enabled && orgId),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function useStorageUsageQuery(params: {
  userId?: string | null;
  orgId?: string | null;
  enabled: boolean;
}) {
  const { userId, orgId, enabled } = params;
  return useQuery<StorageUsageSummary>({
    queryKey: queryKeys.documents.storageUsage(userId, orgId),
    queryFn: () => attachmentsService.getStorageUsage(orgId || undefined),
    enabled: Boolean(enabled && orgId && attachmentsService.isLibraryReal()),
    staleTime: 60_000,
  });
}

export function formatFileSize(bytes?: number | null): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes) || bytes < 0) return '—';
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function getAgreementDateBounds(period: string): { from?: string; to?: string } {
  if (period === 'Last 7 days') {
    const to = new Date();
    const from = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
    return { from: from.toISOString(), to: to.toISOString() };
  }
  if (period === 'Last 30 days') {
    const to = new Date();
    const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
    return { from: from.toISOString(), to: to.toISOString() };
  }
  if (period === 'Last 90 days') {
    const to = new Date();
    const from = new Date(to.getTime() - 90 * 24 * 60 * 60 * 1000);
    return { from: from.toISOString(), to: to.toISOString() };
  }
  return {};
}
