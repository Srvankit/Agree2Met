import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { ReactNode } from 'react';
import { Agreements } from '@/pages/Agreements';
import { Documents } from '@/pages/Documents';
import { DocumentUploadDialog } from '@/components/repository/DocumentUploadDialog';
import { DocumentPreviewDialog } from '@/components/repository/DocumentPreviewDialog';
import { formatFileSize, getAgreementDateBounds } from '@/hooks/useRepositoryData';
import { queryKeys } from '@/lib/queryKeys';
import { agreementsService } from '@/services/agreementsService';
import { attachmentsService } from '@/services/attachmentsService';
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
  useNavigate: () => vi.fn(),
}));

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({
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

describe('UI Phase 5 — Agreements, Archive & Document Management', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/app/agreements');
    mockUseWorkspace.mockReturnValue({
      user: { id: 'usr-1', name: 'Priya Sharma', email: 'priya@acme.io', role: 'OWNER' },
      data: {
        org: 'org-acme',
        orgName: 'Acme Corp',
        demoRole: 'Owner',
        agreements: [],
        categories: ['MSA', 'NDA'],
      },
      update: vi.fn(),
      editAgreement: vi.fn(),
      toast: vi.fn(),
    });
  });

  describe('Query keys & pure repository helpers', () => {
    it('isolates agreement and document cache keys by userId and orgId', () => {
      expect(queryKeys.agreements.list('u1', 'org-a', { page: 1 })).not.toEqual(
        queryKeys.agreements.list('u1', 'org-b', { page: 1 }),
      );
      expect(queryKeys.documents.library('u1', 'org-a', { page: 1 })).not.toEqual(
        queryKeys.documents.library('u2', 'org-a', { page: 1 }),
      );
    });

    it('formats file sizes and builds valid ISO date bounds', () => {
      expect(formatFileSize(null)).toBe('—');
      expect(formatFileSize(0)).toBe('0 B');
      expect(formatFileSize(512)).toBe('512 B');
      expect(formatFileSize(2048)).toBe('2 KB');
      expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB');

      const bounds = getAgreementDateBounds('Last 7 days');
      expect(bounds.from).toBeTruthy();
      expect(bounds.to).toBeTruthy();
      expect(getAgreementDateBounds('All dates')).toEqual({});
    });
  });

  describe('Agreements & Archive real-mode contracts', () => {
    beforeEach(() => {
      vi.spyOn(serviceMode, 'isServiceReal').mockImplementation(
        (svc) => svc === 'agreements' || svc === 'agreements-read' || svc === 'agreements-write',
      );
    });

    it('renders live agreements without hardcoded $25k / 2026-12-31 and hides Highest value sort', async () => {
      const listSpy = vi.spyOn(agreementsService, 'getAgreements').mockResolvedValue({
        data: [
          {
            id: 'agr-real-1',
            referenceNumber: 'ACM-2026-101',
            title: 'Live Master Agreement',
            status: 'DRAFT',
            category: { id: 'c1', name: 'MSA', slug: 'msa', iconName: 'FileText' },
            parties: [{ name: 'Jordan Lee', email: 'jordan@acme.io', role: 'SIGNER' }],
            totalSignersCount: 1,
            completedSignersCount: 0,
            isArchived: false,
            createdAt: '2026-12-10T10:00:00.000Z',
          },
        ],
        meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
      });
      vi.spyOn(agreementsService, 'getCategories').mockResolvedValue([
        { id: 'c1', name: 'MSA', slug: 'msa', iconName: 'FileText', isSystemDefault: true },
      ]);

      renderWithClient(<Agreements />);

      expect((await screen.findAllByText('Live Master Agreement')).length).toBeGreaterThan(0);
      expect(screen.queryByText(/25,000/)).not.toBeInTheDocument();
      expect(screen.queryByText(/2026-12-31/)).not.toBeInTheDocument();
      expect(screen.queryByRole('option', { name: 'Highest value' })).not.toBeInTheDocument();

      // Switch lifecycle tab to Drafts -> passes status=DRAFT
      fireEvent.click(screen.getByRole('tab', { name: 'Drafts' }));
      await waitFor(() => {
        const lastCall = listSpy.mock.calls[listSpy.mock.calls.length - 1]?.[0];
        expect(lastCall?.status).toBe('DRAFT');
        expect(lastCall?.archived).toBe(false);
      });
    });

    it('hides New Agreement and destructive controls for VIEWER role and renders Archive state', async () => {
      mockUseWorkspace.mockReturnValue({
        user: { id: 'usr-v', name: 'Sam Viewer', email: 'sam@acme.io', role: 'VIEWER' },
        data: { org: 'org-acme', orgName: 'Acme Corp', demoRole: 'Viewer', agreements: [], categories: [] },
        update: vi.fn(),
        editAgreement: vi.fn(),
        toast: vi.fn(),
      });
      const spy = vi.spyOn(agreementsService, 'getAgreements').mockResolvedValue({
        data: [],
        meta: { total: 0, page: 1, limit: 10, totalPages: 1 },
      });
      vi.spyOn(agreementsService, 'getCategories').mockResolvedValue([]);

      renderWithClient(<Agreements archive />);

      expect(await screen.findByText('No archived agreements')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Active agreements/i })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /New Agreement/i })).not.toBeInTheDocument();
      expect(spy.mock.calls[0]?.[0]?.archived).toBe(true);
    });

    it('renders ErrorState without demo fallback on API failure', async () => {
      vi.spyOn(agreementsService, 'getAgreements').mockRejectedValue(new Error('Repository offline'));
      vi.spyOn(agreementsService, 'getCategories').mockResolvedValue([]);

      renderWithClient(<Agreements />);

      expect(await screen.findByText('Unable to load agreements')).toBeInTheDocument();
      expect(screen.getByText('Repository offline')).toBeInTheDocument();
    });
  });

  describe('Documents Library, Upload validation & Safe Preview', () => {
    it('renders unified library, storage quota bar, and blocks INFECTED file preview', async () => {
      const toastMock = vi.fn();
      mockUseWorkspace.mockReturnValue({
        user: { id: 'usr-1', name: 'Priya Sharma', email: 'priya@acme.io', role: 'OWNER' },
        data: { org: 'org-acme', orgName: 'Acme Corp', demoRole: 'Owner', agreements: [] },
        toast: toastMock,
      });
      vi.spyOn(serviceMode, 'isServiceReal').mockImplementation(
        (svc) => svc === 'documents' || svc === 'documents-library',
      );
      vi.spyOn(attachmentsService, 'isLibraryReal').mockReturnValue(true);
      vi.spyOn(attachmentsService, 'getStorageUsage').mockResolvedValue({
        usedBytes: 5 * 1024 * 1024,
        attachmentsBytes: 2 * 1024 * 1024,
        documentsBytes: 3 * 1024 * 1024,
        attachmentCount: 1,
        documentCount: 1,
        quotaBytes: 100 * 1024 * 1024,
        purgeRetentionDays: 30,
        maxUploadBytes: 10 * 1024 * 1024,
        percentUsed: 5,
      });
      vi.spyOn(attachmentsService, 'listUnifiedLibrary').mockResolvedValue({
        items: [
          {
            id: 'att-bad',
            kind: 'ATTACHMENT',
            agreementId: 'agr-1',
            agreementTitle: 'MSA 2026',
            referenceNumber: 'ACM-001',
            agreementStatus: 'DRAFT',
            filename: 'suspicious.pdf',
            documentType: 'ATTACHMENT',
            mimeType: 'application/pdf',
            status: 'INFECTED',
            fileSizeBytes: 1024,
            sha256: 'abc123',
            pageCount: null,
            versionNumber: null,
            createdAt: '2026-12-10T10:00:00.000Z',
          },
        ],
        pagination: { total: 1, page: 1, limit: 12, totalPages: 1 },
      });

      renderWithClient(<Documents />);

      expect((await screen.findAllByText('suspicious.pdf')).length).toBeGreaterThan(0);
      expect(await screen.findByLabelText('Organization storage quota usage')).toBeInTheDocument();

      fireEvent.click(screen.getAllByRole('button', { name: /Preview suspicious\.pdf/i })[0]!);
      expect(toastMock).toHaveBeenCalledWith(expect.stringMatching(/Preview blocked/i));
    });

    it('rejects unsupported extensions and oversized files before uploading', () => {
      renderWithClient(
        <DocumentUploadDialog
          open
          onOpenChange={vi.fn()}
          agreements={[{ id: 'agr-1', title: 'Draft MSA', referenceNumber: 'ACM-1' }]}
          maxUploadBytes={1024}
        />,
      );

      const input = document.body.querySelector('input[type="file"]') as HTMLInputElement;
      expect(input).toBeTruthy();

      const badExe = new File(['abc'], 'payload.exe', { type: 'application/octet-stream' });
      fireEvent.change(input, { target: { files: [badExe] } });
      expect(screen.getByText(/Unsupported file type/i)).toBeInTheDocument();

      const bigPdf = new File([new Uint8Array(2048)], 'huge.pdf', { type: 'application/pdf' });
      fireEvent.change(input, { target: { files: [bigPdf] } });
      expect(screen.getByText(/exceeds the maximum upload limit/i)).toBeInTheDocument();
    });

    it('renders safe fallback for unsupported Office document preview without iframe/object/embed', () => {
      renderWithClient(
        <DocumentPreviewDialog
          open
          onOpenChange={vi.fn()}
          document={{
            id: 'd1',
            filename: 'schedule.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            fileSizeBytes: 12288,
            scanStatus: 'CLEAN',
          }}
          previewUrl="https://example.invalid/signed"
        />,
      );

      expect(screen.getByText(/Inline preview is not available/i)).toBeInTheDocument();
      expect(document.querySelector('iframe, object, embed')).toBeNull();
    });

    it('reserves storage quota card geometry while storage usage is still loading to avoid CLS', async () => {
      vi.spyOn(serviceMode, 'isServiceReal').mockImplementation(
        (svc) => svc === 'documents' || svc === 'documents-library',
      );
      vi.spyOn(attachmentsService, 'getStorageUsage').mockImplementation(
        () => new Promise(() => {}),
      );
      vi.spyOn(attachmentsService, 'listUnifiedLibrary').mockResolvedValue({
        items: [],
        pagination: { total: 0, page: 1, limit: 12, totalPages: 1 },
      });

      renderWithClient(<Documents />);

      const quotaSection = await screen.findByLabelText('Organization storage usage');
      expect(quotaSection.className).toContain('min-h-[92px]');
      expect(quotaSection.className).toContain('sm:min-h-[70px]');
      expect(screen.getByLabelText('Loading storage usage')).toHaveAttribute('aria-busy', 'true');
    });
  });
});
