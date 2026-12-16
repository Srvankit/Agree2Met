import { resolveApiBaseUrl, ApiError, request } from './api';
import { isServiceReal } from './serviceMode';
import { load as loadMock, persist as persistMock } from './mock/index';

export interface AttachmentItem {
  id: string;
  agreementId: string;
  agreementVersionId: string | null;
  uploadedBy: string;
  originalFilename: string;
  sanitizedFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  scanStatus: 'PENDING' | 'CLEAN' | 'INFECTED' | 'ERROR' | 'SKIPPED' | string;
  scannedAt: string | null;
  createdAt: string;
}

export interface StorageUsageSummary {
  usedBytes: number;
  attachmentsBytes: number;
  documentsBytes: number;
  attachmentCount: number;
  documentCount: number;
  quotaBytes: number;
  purgeRetentionDays: number;
  maxUploadBytes: number;
  percentUsed: number;
}

export interface OrgStorageSettings {
  organizationId: string;
  storageQuotaBytes: number;
  purgeRetentionDays: number;
  maxUploadBytes: number;
  updatedBy?: string | null;
  updatedAt?: string;
}

export interface UnifiedLibraryItem {
  id: string;
  kind: 'PDF' | 'ATTACHMENT';
  agreementId: string;
  agreementTitle: string;
  referenceNumber: string;
  agreementStatus: string;
  filename: string;
  documentType: string;
  mimeType: string;
  status: string;
  fileSizeBytes: number | null;
  sha256: string | null;
  pageCount: number | null;
  versionNumber: number | null;
  createdAt: string;
}

function getCsrfToken(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)(?:csrf_token|XSRF-TOKEN)=([^;]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

const orgHeaders = (orgId?: string): Record<string, string> =>
  orgId ? { 'X-Organization-ID': orgId } : {};

export const attachmentsService = {
  isReal(): boolean {
    return isServiceReal('attachments');
  },

  isLibraryReal(): boolean {
    return isServiceReal('documents-library') || isServiceReal('documents');
  },

  async listAttachments(agreementId: string, orgId?: string): Promise<AttachmentItem[]> {
    if (!this.isReal()) {
      const mockData = loadMock();
      const ag = (mockData.agreements || []).find((a: any) => a.id === agreementId);
      return (ag?.files || []).map((f: any) => ({
        id: f.id,
        agreementId,
        agreementVersionId: null,
        uploadedBy: 'usr-demo-01',
        originalFilename: f.name,
        sanitizedFilename: f.name,
        mimeType: f.type || 'application/pdf',
        fileSizeBytes: f.size || 0,
        sha256: f.sha256 || '0'.repeat(64),
        scanStatus: 'SKIPPED',
        scannedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      }));
    }

    const res = await request<{ data: AttachmentItem[] }>(`/agreements/${agreementId}/attachments`, {
      method: 'GET',
      headers: orgHeaders(orgId),
    });
    return res.data || [];
  },

  uploadAttachment(
    agreementId: string,
    file: File,
    opts?: {
      orgId?: string;
      onProgress?: (percent: number) => void;
      signal?: AbortSignal;
    },
  ): Promise<AttachmentItem> {
    if (!this.isReal()) {
      return new Promise((resolve) => {
        opts?.onProgress?.(100);
        const mockData = loadMock();
        const item: AttachmentItem = {
          id: `mock-att-${Date.now()}`,
          agreementId,
          agreementVersionId: null,
          uploadedBy: 'usr-demo-01',
          originalFilename: file.name,
          sanitizedFilename: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileSizeBytes: file.size,
          sha256: '0'.repeat(64),
          scanStatus: 'SKIPPED',
          scannedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        };
        mockData.agreements = (mockData.agreements || []).map((a: any) =>
          a.id === agreementId
            ? {
                ...a,
                files: [
                  ...(a.files || []),
                  { id: item.id, name: file.name, size: file.size, type: file.type, content: '#' },
                ],
              }
            : a,
        );
        persistMock(mockData);
        resolve(item);
      });
    }

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const url = `${resolveApiBaseUrl()}/agreements/${agreementId}/attachments`;
      xhr.open('POST', url, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');

      const csrf = getCsrfToken();
      if (csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);
      if (opts?.orgId) xhr.setRequestHeader('X-Organization-ID', opts.orgId);

      const onAbort = () => {
        xhr.abort();
      };
      if (opts?.signal) {
        if (opts.signal.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        opts.signal.addEventListener('abort', onAbort, { once: true });
      }

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) {
          opts?.onProgress?.(Math.min(99, Math.round((e.loaded / e.total) * 100)));
        }
      };

      xhr.onabort = () => {
        opts?.signal?.removeEventListener('abort', onAbort);
        reject(new DOMException('Upload cancelled', 'AbortError'));
      };

      xhr.onerror = () => {
        opts?.signal?.removeEventListener('abort', onAbort);
        reject(new ApiError('Network error during upload', 0, 'NETWORK_ERROR'));
      };

      xhr.onload = () => {
        opts?.signal?.removeEventListener('abort', onAbort);
        let json: any = null;
        try {
          json = JSON.parse(xhr.responseText || '{}');
        } catch {
          json = null;
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          opts?.onProgress?.(100);
          resolve(json?.data || json);
          return;
        }
        reject(
          new ApiError(
            json?.error?.message || `Upload failed with status ${xhr.status}`,
            xhr.status,
            json?.error?.code || 'UPLOAD_FAILED',
            json?.error?.details || [],
          ),
        );
      };

      const form = new FormData();
      form.append('file', file, file.name);
      xhr.send(form);
    });
  },

  async getDownloadUrl(
    agreementId: string,
    attachmentId: string,
    disposition: 'inline' | 'attachment' = 'attachment',
    orgId?: string,
  ): Promise<{ downloadUrl: string; filename: string; mimeType: string; fileSizeBytes: number; sha256: string }> {
    const res = await request<{
      data: { downloadUrl: string; filename: string; mimeType: string; fileSizeBytes: number; sha256: string };
    }>(`/agreements/${agreementId}/attachments/${attachmentId}/download?disposition=${disposition}`, {
      method: 'GET',
      headers: orgHeaders(orgId),
    });
    return res.data;
  },

  async deleteAttachment(agreementId: string, attachmentId: string, orgId?: string) {
    if (!this.isReal()) {
      const mockData = loadMock();
      mockData.agreements = (mockData.agreements || []).map((a: any) =>
        a.id === agreementId ? { ...a, files: (a.files || []).filter((f: any) => f.id !== attachmentId) } : a,
      );
      persistMock(mockData);
      return { id: attachmentId };
    }

    const res = await request<{ data: { id: string; deletedAt: string; purgeAfter: string } }>(
      `/agreements/${agreementId}/attachments/${attachmentId}`,
      {
        method: 'DELETE',
        headers: orgHeaders(orgId),
      },
    );
    return res.data;
  },

  async getStorageUsage(orgId?: string): Promise<StorageUsageSummary> {
    if (!this.isLibraryReal()) {
      return {
        usedBytes: 0,
        attachmentsBytes: 0,
        documentsBytes: 0,
        attachmentCount: 0,
        documentCount: 0,
        quotaBytes: 1024 * 1024 * 1024,
        purgeRetentionDays: 30,
        maxUploadBytes: 10 * 1024 * 1024,
        percentUsed: 0,
      };
    }

    const res = await request<{ data: StorageUsageSummary }>('/documents/storage-usage', {
      method: 'GET',
      headers: orgHeaders(orgId),
    });
    return res.data;
  },

  async listUnifiedLibrary(
    params?: { page?: number; limit?: number; kind?: 'ALL' | 'PDF' | 'ATTACHMENT'; status?: string; search?: string },
    orgId?: string,
  ): Promise<{ items: UnifiedLibraryItem[]; pagination: { total: number; page: number; limit: number; totalPages: number } }> {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    if (params?.kind) query.set('kind', params.kind);
    if (params?.status) query.set('status', params.status);
    if (params?.search) query.set('search', params.search);

    const qs = query.toString();
    const res = await request<{
      data: { items: UnifiedLibraryItem[]; pagination: { total: number; page: number; limit: number; totalPages: number } };
    }>(`/documents/library${qs ? `?${qs}` : ''}`, {
      method: 'GET',
      headers: orgHeaders(orgId),
    });
    return res.data;
  },

  async getOrgStorageSettings(organizationId: string): Promise<OrgStorageSettings> {
    if (!this.isReal()) {
      return {
        organizationId,
        storageQuotaBytes: 1024 * 1024 * 1024,
        purgeRetentionDays: 30,
        maxUploadBytes: 10 * 1024 * 1024,
      };
    }
    const res = await request<{ data: OrgStorageSettings }>(`/organizations/${organizationId}/storage-settings`, {
      method: 'GET',
      headers: orgHeaders(organizationId),
    });
    return res.data;
  },

  async updateOrgStorageSettings(
    organizationId: string,
    payload: { storageQuotaBytes: number; purgeRetentionDays: number; maxUploadBytes: number },
  ): Promise<OrgStorageSettings> {
    const res = await request<{ data: OrgStorageSettings }>(`/organizations/${organizationId}/storage-settings`, {
      method: 'PUT',
      headers: orgHeaders(organizationId),
      body: payload,
    });
    return res.data;
  },
};
