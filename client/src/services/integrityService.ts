import { request } from './api';
import { isServiceReal } from './serviceMode';

export interface IntegrityResultItem {
  targetType: 'VERSION_SNAPSHOT' | 'AUDIT_CHAIN' | 'DOCUMENT_PDF' | 'ATTACHMENT';
  targetId: string;
  label: string;
  expectedSha256?: string | null;
  actualSha256?: string | null;
  status: 'OK' | 'MISMATCH' | 'MISSING' | 'ERROR';
  detail: string;
}

export interface IntegrityCheckItem {
  id: string;
  organizationId: string;
  agreementId: string;
  requestedBy: string | null;
  triggerSource: 'MANUAL' | 'CRON' | string;
  status: 'PENDING' | 'RUNNING' | 'OK' | 'MISMATCH' | 'MISSING' | 'ERROR';
  overallResult: 'OK' | 'MISMATCH' | 'MISSING' | 'ERROR' | null;
  auditChainValid: boolean | null;
  versionHashesValid: boolean | null;
  results: IntegrityResultItem[];
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

const orgHeaders = (orgId?: string): Record<string, string> =>
  orgId ? { 'X-Organization-ID': orgId } : {};

export const integrityService = {
  isReal(): boolean {
    return isServiceReal('integrity');
  },

  async triggerCheck(agreementId: string, orgId?: string): Promise<IntegrityCheckItem> {
    if (!this.isReal()) {
      const now = new Date().toISOString();
      return {
        id: `mock-chk-${Date.now()}`,
        organizationId: orgId || 'mock-org',
        agreementId,
        requestedBy: 'usr-demo-01',
        triggerSource: 'MANUAL',
        status: 'OK',
        overallResult: 'OK',
        auditChainValid: true,
        versionHashesValid: true,
        results: [],
        errorMessage: null,
        startedAt: now,
        completedAt: now,
        createdAt: now,
      };
    }

    const res = await request<{ data: IntegrityCheckItem }>(`/agreements/${agreementId}/integrity-check`, {
      method: 'POST',
      headers: orgHeaders(orgId),
      body: {},
    });
    return res.data;
  },

  async listChecks(agreementId: string, orgId?: string): Promise<IntegrityCheckItem[]> {
    if (!this.isReal()) return [];
    const res = await request<{ data: IntegrityCheckItem[] }>(`/agreements/${agreementId}/integrity-checks`, {
      method: 'GET',
      headers: orgHeaders(orgId),
    });
    return res.data || [];
  },

  async getCheck(agreementId: string, checkId: string, orgId?: string): Promise<IntegrityCheckItem> {
    const res = await request<{ data: IntegrityCheckItem }>(`/agreements/${agreementId}/integrity-checks/${checkId}`, {
      method: 'GET',
      headers: orgHeaders(orgId),
    });
    return res.data;
  },

  async pollUntilComplete(
    agreementId: string,
    checkId: string,
    maxAttempts = 20,
    intervalMs = 1000,
    orgId?: string,
  ): Promise<IntegrityCheckItem> {
    for (let i = 0; i < maxAttempts; i++) {
      const item = await this.getCheck(agreementId, checkId, orgId);
      if (item.status !== 'PENDING' && item.status !== 'RUNNING') {
        return item;
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new Error('Integrity check timed out. Refresh history shortly.');
  },

  /**
   * Computes local SHA-256 checksum inside the browser using Web Crypto API for independent file verification.
   */
  async computeFileSha256Browser(file: File): Promise<string> {
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      throw new Error('Web Crypto SHA-256 verification is unavailable in this browser context.');
    }
    const buf = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  },
};
