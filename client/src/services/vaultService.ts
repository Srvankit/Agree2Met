import { apiClient } from './api';

export interface VaultDocument {
  id: string;
  originalFilename: string;
  sanitizedFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  scanStatus: 'PENDING_SCAN' | 'CLEAN' | 'INFECTED' | 'SCAN_ERROR' | string;
  scanDetail: string | null;
  scannedAt: string | null;
  createdAt: string;
}

export interface VaultUsage {
  documentCount: number;
  pendingScanCount: number;
  cleanCount: number;
  blockedCount: number;
  usedBytes: number;
  quotaBytes: number;
  maxUploadBytes: number;
}

function unwrap<T>(res: any): T {
  return (res && typeof res === 'object' && 'data' in res ? res.data : res) as T;
}

export const vaultService = {
  async getUsage(): Promise<VaultUsage> {
    const res = await apiClient.get<any>('/vault/usage');
    return unwrap<VaultUsage>(res);
  },

  async listDocuments(): Promise<VaultDocument[]> {
    const res = await apiClient.get<any>('/vault/documents');
    const data = unwrap<{ documents?: VaultDocument[] }>(res);
    return data?.documents ?? [];
  },

  async uploadDocument(file: File): Promise<VaultDocument> {
    const form = new FormData();
    form.append('file', file);
    const res = await apiClient.post<any>('/vault/documents', form);
    const data = unwrap<{ document: VaultDocument }>(res);
    return data.document;
  },

  async getDownloadUrl(
    documentId: string,
    disposition: 'attachment' | 'inline' = 'attachment',
  ): Promise<{ downloadUrl: string; filename: string; mimeType: string; expiresIn: number }> {
    const params = new URLSearchParams({ disposition });
    const res = await apiClient.get<any>(
      `/vault/documents/${encodeURIComponent(documentId)}/download?${params.toString()}`,
    );
    return unwrap(res);
  },

  async deleteDocument(documentId: string): Promise<{ deleted: true }> {
    const res = await apiClient.delete<any>(`/vault/documents/${encodeURIComponent(documentId)}`);
    return unwrap<{ deleted: true }>(res);
  },
};
