import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as api from '../services/api';
import { documentsService } from '../services/documentsService';
import { agreementsService } from '../services/agreementsService';

describe('Phase 6 Agreement Management & Documents Services', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('VITE_APP_MODE', 'real');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('documentsService', () => {
    it('requests PDF generation via POST /agreements/:id/documents/pdf', async () => {
      const mockDoc = {
        id: 'doc-uuid-1',
        agreementId: 'agr-uuid-1',
        agreementVersionId: 'ver-uuid-1',
        documentType: 'GENERATED_PDF',
        status: 'READY',
        storageKey: 'documents/org-1/agr-1/v1.pdf',
        fileSizeBytes: 54321,
        pageCount: 3,
        templateVersion: 'v1',
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockDoc,
      });

      const res = await documentsService.requestPdf('agr-uuid-1', { versionNumber: 1, templateVersion: 'v1' }, 'org-123');

      expect(res).toEqual(mockDoc);
      expect(spy).toHaveBeenCalledWith('/agreements/agr-uuid-1/documents/pdf', {
        method: 'POST',
        headers: { 'X-Organization-ID': 'org-123' },
        body: JSON.stringify({ versionNumber: 1, templateVersion: 'v1' }),
      });
    });

    it('fetches document by ID via GET /documents/:id', async () => {
      const mockDoc = {
        id: 'doc-uuid-1',
        status: 'READY',
        pageCount: 3,
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockDoc,
      });

      const res = await documentsService.getDocumentById('doc-uuid-1', 'org-123');
      expect(res).toEqual(mockDoc);
      expect(spy).toHaveBeenCalledWith('/documents/doc-uuid-1', {
        method: 'GET',
        headers: { 'X-Organization-ID': 'org-123' },
      });
    });

    it('fetches document download presigned URL via GET /documents/:id/download', async () => {
      const mockDownload = {
        downloadUrl: 'https://storage.local/presigned-url?signature=abc',
        filename: 'Agreement_A2M-001_v1.pdf',
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockDownload,
      });

      const res = await documentsService.downloadDocument('doc-uuid-1', 'org-123');
      expect(res).toEqual(mockDownload);
      expect(spy).toHaveBeenCalledWith('/documents/doc-uuid-1/download', {
        method: 'GET',
        headers: { 'X-Organization-ID': 'org-123' },
      });
    });

    it('polls document until READY status is returned', async () => {
      vi.spyOn(documentsService, 'getDocumentById')
        .mockResolvedValueOnce({ id: 'doc-1', status: 'PENDING' } as any)
        .mockResolvedValueOnce({ id: 'doc-1', status: 'PROCESSING' } as any)
        .mockResolvedValueOnce({ id: 'doc-1', status: 'READY', pageCount: 2 } as any);

      const res = await documentsService.pollPdfUntilReady('doc-1', 5, 10, 'org-123');
      expect(res.status).toBe('READY');
      expect(res.pageCount).toBe(2);
    });

    it('throws error when polling document that enters FAILED status', async () => {
      vi.spyOn(documentsService, 'getDocumentById')
        .mockResolvedValueOnce({ id: 'doc-1', status: 'PROCESSING' } as any)
        .mockResolvedValueOnce({ id: 'doc-1', status: 'FAILED', errorMessage: 'Rendering timeout' } as any);

      await expect(documentsService.pollPdfUntilReady('doc-1', 5, 10, 'org-123')).rejects.toThrow(
        'Rendering timeout'
      );
    });

    it('lists organization documents library via GET /documents', async () => {
      const mockList = {
        data: [
          { id: 'doc-1', status: 'READY', fileSizeBytes: 12345 },
          { id: 'doc-2', status: 'READY', fileSizeBytes: 23456 },
        ],
        meta: { total: 2, page: 1, limit: 10, totalPages: 1 },
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce(mockList);

      const res = await documentsService.listOrganizationDocuments({ page: 1, limit: 10, search: 'Non-Disclosure' }, 'org-123');

      expect(res.documents).toHaveLength(2);
      expect(res.pagination.total).toBe(2);
      expect(spy).toHaveBeenCalledWith('/documents?page=1&limit=10&search=Non-Disclosure', {
        method: 'GET',
        headers: { 'X-Organization-ID': 'org-123' },
      });
    });
  });

  describe('agreementsService bulk and search operations', () => {
    it('executes bulk action via POST /agreements/bulk', async () => {
      const mockBulkResult = {
        action: 'archive',
        successCount: 2,
        failureCount: 0,
        successful: ['agr-1', 'agr-2'],
        failed: [],
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockBulkResult,
      });

      const res = await agreementsService.bulkAction('archive', ['agr-1', 'agr-2'], 'org-123');

      expect(res).toEqual(mockBulkResult);
      expect(spy).toHaveBeenCalledWith('/agreements/bulk', {
        method: 'POST',
        headers: { 'X-Organization-ID': 'org-123' },
        body: JSON.stringify({ action: 'archive', agreementIds: ['agr-1', 'agr-2'] }),
      });
    });

    it('passes q parameter and relevance sortBy to GET /agreements', async () => {
      const mockList = {
        data: [{ id: 'agr-1', title: 'Consulting Contract', referenceNumber: 'A2M-100' }],
        meta: { total: 1, page: 1, limit: 8, totalPages: 1 },
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce(mockList);

      const res = await agreementsService.getAgreements(
        { page: 1, limit: 8, q: 'Consulting', sortBy: 'relevance', sortOrder: 'desc' },
        'org-123'
      );

      expect(res.data).toHaveLength(1);
      expect(spy).toHaveBeenCalledWith('/agreements?page=1&limit=8&q=Consulting&sortBy=relevance&sortOrder=desc', {
        method: 'GET',
        headers: { 'X-Organization-ID': 'org-123' },
      });
    });
  });
});
