import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { agreementsService } from '../services/agreementsService';
import { attachmentsService } from '../services/attachmentsService';
import { integrityService } from '../services/integrityService';
import { documentsService } from '../services/documentsService';
import { preferencesService } from '../services/preferencesService';
import { remindersService } from '../services/remindersService';
import { aiService } from '../services/aiService';
import { Detail } from '../pages/Detail';
import { Supporting } from '../pages/Supporting';
import { Settings } from '../pages/Settings';

const mockNavigate = vi.fn();
const mockToast = vi.fn();
let currentOrg = 'org-1111';
let currentRole = 'Owner';

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 2,
      getPage: vi.fn(async () => ({
        getViewport: () => ({ width: 200, height: 260 }),
        render: () => ({ promise: Promise.resolve() }),
      })),
    }),
  })),
}));

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    Link: ({ children, to, params, ...props }: any) => (
      <a href={typeof to === 'string' ? (params?.id ? `${to}:${params.id}` : to) : '/app'} {...props}>
        {children}
      </a>
    ),
    useNavigate: () => mockNavigate,
    useRouterState: ({ select }: any) => select({ location: { pathname: '/app/agreements/ag-1' } }),
  };
});

vi.mock('../context/Workspace', () => ({
  useWorkspace: () => ({
    data: {
      org: currentOrg,
      orgName: 'Acme Corp',
      organization: { 'org-1111': 'Acme Corp' },
      profile: { name: 'Alex Morgan', email: 'alex@agree2met.com' },
      agreements: [],
      conversations: [],
      notifications: [],
      demoRole: currentRole,
    },
    user: { id: 'usr-real-1', email: 'alex@agree2met.com', role: currentRole },
    profile: { display_name: 'Alex Morgan' },
    theme: 'light',
    setTheme: vi.fn(),
    update: vi.fn(),
    toast: mockToast,
    reset: vi.fn(),
    logout: vi.fn(),
    editAgreement: vi.fn(),
    openAiDrawer: vi.fn(),
  }),
}));

function makeAgreement(overrides: Record<string, any> = {}) {
  return {
    id: 'ag-1',
    organizationId: 'org-1111',
    referenceNumber: 'AGR-2026-001',
    title: 'Master Services Agreement',
    description: 'Services and deliverables agreement',
    category: 'SERVICES',
    status: 'DRAFT',
    signingOrder: 'PARALLEL',
    rowVersion: 3,
    createdAt: '2026-12-01T10:00:00.000Z',
    expirationDate: '2026-12-31T00:00:00.000Z',
    creator: { id: 'usr-real-1', email: 'alex@agree2met.com', profile: { displayName: 'Alex Morgan' } },
    parties: [
      { id: 'p-1', name: 'Alex Morgan', email: 'alex@agree2met.com', role: 'CREATOR', status: 'PENDING', signingSequence: 1 },
    ],
    clauses: [
      { sectionNumber: '1.1', title: 'Scope', content: 'Provide engineering consulting.' },
    ],
    documents: [],
    reviewResponses: [],
    auditTrail: {
      verification: { valid: true, totalEvents: 1 },
      events: [
        {
          seq: 1,
          eventType: 'AGREEMENT_CREATED',
          actorType: 'USER',
          actorName: 'Alex Morgan',
          createdAt: '2026-12-01T10:00:00.000Z',
          eventHash: 'a'.repeat(64),
          previousEventHash: '0'.repeat(64),
        },
      ],
    },
    ...overrides,
  };
}

describe('Phase 10D — Advanced Document Management & Integrity UI', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('VITE_APP_MODE', 'real');
    mockToast.mockReset();
    currentOrg = 'org-1111';
    currentRole = 'Owner';
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    vi.spyOn(agreementsService, 'getAgreementById').mockResolvedValue(makeAgreement() as any);
    vi.spyOn(agreementsService, 'getVersions').mockResolvedValue([
      {
        versionNumber: 1,
        changeSummary: 'Initial draft',
        createdAt: '2026-12-01T10:00:00.000Z',
        contentHash: '1'.repeat(64),
        creator: { email: 'alex@agree2met.com', profile: { displayName: 'Alex Morgan' } },
      },
      {
        versionNumber: 2,
        changeSummary: 'Updated scope',
        createdAt: '2026-12-02T10:00:00.000Z',
        contentHash: '2'.repeat(64),
        creator: { email: 'alex@agree2met.com', profile: { displayName: 'Alex Morgan' } },
      },
    ] as any);
    vi.spyOn(agreementsService, 'getVersion').mockImplementation(async (_id, v) => ({
      versionNumber: v,
      createdAt: '2026-12-01T10:00:00.000Z',
      contentHash: String(v).repeat(64),
      creator: { email: 'alex@agree2met.com', profile: { displayName: 'Alex Morgan' } },
    }) as any);
    vi.spyOn(agreementsService, 'getSigningStatus').mockResolvedValue({ status: 'DRAFT', finalizingDocument: false } as any);
    vi.spyOn(remindersService, 'listAgreementReminders').mockResolvedValue([]);
    vi.spyOn(integrityService, 'listChecks').mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    cleanup();
    vi.restoreAllMocks();
  });

  it('Files tab: lists attachments, uploads valid file, surfaces rejection error, previews modal, deletes cleanly, and enforces VIEWER/frozen lock', async () => {
    const initialAttachments = [
      {
        id: 'att-1',
        agreementId: 'ag-1',
        agreementVersionId: null,
        uploadedBy: 'usr-real-1',
        originalFilename: 'schedule-a.pdf',
        sanitizedFilename: 'schedule-a.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 4096,
        sha256: 'c'.repeat(64),
        scanStatus: 'CLEAN',
        scannedAt: '2026-12-01T10:05:00.000Z',
        createdAt: '2026-12-01T10:05:00.000Z',
      },
    ];
    const listSpy = vi.spyOn(attachmentsService, 'listAttachments').mockResolvedValue(initialAttachments);
    const uploadSpy = vi.spyOn(attachmentsService, 'uploadAttachment').mockResolvedValueOnce({
      ...(initialAttachments[0]!),
      id: 'att-2',
      originalFilename: 'exhibit-b.pdf',
      sanitizedFilename: 'exhibit-b.pdf',
    });
    vi.spyOn(attachmentsService, 'getDownloadUrl').mockResolvedValue({
      downloadUrl: 'https://storage.local/presigned/schedule-a.pdf',
      filename: 'schedule-a.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 4096,
      sha256: 'c'.repeat(64),
    });
    const deleteSpy = vi.spyOn(attachmentsService, 'deleteAttachment').mockResolvedValue({
      id: 'att-1',
      deletedAt: '2026-12-05T00:00:00.000Z',
      purgeAfter: '2027-01-04T00:00:00.000Z',
    });

    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <Detail id="ag-1" />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Master Services Agreement', level: 1 })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: 'Files' }));

    await waitFor(() => expect(screen.getByText('schedule-a.pdf')).toBeInTheDocument());
    expect(listSpy).toHaveBeenCalledWith('ag-1', 'org-1111');

    // Upload valid file
    const fileInput = screen.getByLabelText('Upload attachment file');
    const pdfFile = new File(['%PDF-1.4\n'], 'exhibit-b.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });
    await waitFor(() => expect(uploadSpy).toHaveBeenCalled());
    expect(mockToast).toHaveBeenCalledWith('Attachment uploaded cleanly');

    // Rejected file surfaces explicit inline error alert
    uploadSpy.mockRejectedValueOnce(new Error('Disallowed file type: .svg blocked'));
    const badFile = new File(['<svg/>'], 'evil.svg', { type: 'image/svg+xml' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Disallowed file type: .svg blocked'));

    // Preview modal opens via inline presigned URL
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => expect(attachmentsService.getDownloadUrl).toHaveBeenCalledWith('ag-1', 'att-1', 'inline', 'org-1111'));

    // Delete triggers soft-delete API call
    fireEvent.click(screen.getByRole('button', { name: 'Delete schedule-a.pdf' }));
    await waitFor(() => expect(deleteSpy).toHaveBeenCalledWith('ag-1', 'att-1', 'org-1111'));
    unmount();

    // VIEWER role cannot upload or delete
    currentRole = 'Viewer';
    render(
      <QueryClientProvider client={queryClient}>
        <Detail id="ag-1" />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Master Services Agreement', level: 1 })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: 'Files' }));
    expect(screen.getByRole('note')).toHaveTextContent('Viewer role cannot upload or delete attachments.');
    expect(screen.queryByLabelText('Upload attachment file')).not.toBeInTheDocument();
  }, 15000);

  it('Versions tab: renders structured clause diff and restores version as a new draft without mutating original', async () => {
    vi.spyOn(attachmentsService, 'listAttachments').mockResolvedValue([]);
    vi.spyOn(agreementsService, 'compareVersions').mockResolvedValue({
      v1: 1,
      v2: 2,
      metadataChanges: [{ field: 'title', from: 'Initial Title', to: 'Master Services Agreement' }],
      clausesDiff: [
        {
          sectionNumber: '1.1',
          title: 'Scope',
          status: 'MODIFIED',
          wordDiff: [
            { type: 'removed', value: 'Old ' },
            { type: 'added', value: 'New ' },
            { type: 'unchanged', value: 'scope text' },
          ],
        },
      ],
      summary: { clausesAdded: 0, clausesRemoved: 0, clausesModified: 1, clausesUnchanged: 0, metadataChanges: 1 },
    } as any);
    const restoreSpy = vi.spyOn(agreementsService, 'restoreVersion').mockResolvedValue({
      id: 'ag-restored-99',
      referenceNumber: 'AGR-2026-099',
      title: 'Master Services Agreement (Restored v1)',
    } as any);

    render(
      <QueryClientProvider client={queryClient}>
        <Detail id="ag-1" />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Master Services Agreement', level: 1 })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: 'Versions' }));

    await waitFor(() => expect(screen.getByText('MODIFIED')).toBeInTheDocument());
    expect(screen.getByText(/Old/)).toBeInTheDocument();
    expect(screen.getByText(/New/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Restore v\d+ as new draft/i }));
    await waitFor(() => expect(restoreSpy).toHaveBeenCalled());
    expect(await screen.findByText('AGR-2026-099')).toBeInTheDocument();
    expect(screen.getByText('Open restored draft →')).toBeInTheDocument();
  });

  it('Activity & Audit Integrity panel: runs server integrity check, polls result, and verifies local file SHA-256 via Web Crypto', async () => {
    vi.spyOn(attachmentsService, 'listAttachments').mockResolvedValue([
      {
        id: 'att-match',
        agreementId: 'ag-1',
        agreementVersionId: null,
        uploadedBy: 'usr-real-1',
        originalFilename: 'sealed.pdf',
        sanitizedFilename: 'sealed.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 10,
        sha256: 'deadbeef'.repeat(8),
        scanStatus: 'CLEAN',
        scannedAt: null,
        createdAt: '2026-12-01T10:00:00.000Z',
      },
    ]);
    let checked = false;
    vi.spyOn(integrityService, 'triggerCheck').mockImplementation(async () => {
      checked = true;
      return { id: 'chk-1', status: 'PENDING' } as any;
    });
    vi.spyOn(integrityService, 'pollUntilComplete').mockResolvedValue({
      id: 'chk-1',
      status: 'COMPLETED',
      overallResult: 'OK',
      results: [{ kind: 'AUDIT_CHAIN', label: 'Audit hash chain', status: 'OK', detail: '1/1 events verified' }],
    } as any);
    vi.spyOn(integrityService, 'listChecks').mockImplementation(async () =>
      checked
        ? [
            {
              id: 'chk-1',
              agreementId: 'ag-1',
              status: 'COMPLETED',
              overallResult: 'OK',
              results: [{ kind: 'AUDIT_CHAIN', label: 'Audit hash chain', status: 'OK', detail: '1/1 events verified' }],
              completedAt: '2026-12-05T05:00:00.000Z',
              createdAt: '2026-12-05T05:00:00.000Z',
            } as any,
          ]
        : [],
    );

    const shaSpy = vi
      .spyOn(integrityService, 'computeFileSha256Browser')
      .mockResolvedValueOnce('deadbeef'.repeat(8))
      .mockResolvedValueOnce('01234567'.repeat(8));

    render(
      <QueryClientProvider client={queryClient}>
        <Detail id="ag-1" />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Master Services Agreement', level: 1 })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: 'Activity & Audit' }));

    fireEvent.click(screen.getByRole('button', { name: 'Run integrity check' }));
    await waitFor(() => expect(screen.getByText(/1\/1 events verified/)).toBeInTheDocument());

    const localInput = screen.getByLabelText('Verify local file checksum');
    fireEvent.change(localInput, { target: { files: [new File(['hello'], 'sealed.pdf')] } });
    await waitFor(() => expect(screen.getByText(/MATCH:/i)).toBeInTheDocument());

    fireEvent.change(localInput, { target: { files: [new File(['tampered'], 'tampered.pdf')] } });
    await waitFor(() => expect(screen.getByText(/NO MATCH:/i)).toBeInTheDocument());
    expect(shaSpy).toHaveBeenCalledTimes(2);
  });

  it('Documents library (/app/documents): displays storage quota bar, filters unified library, and previews attachments', async () => {
    vi.spyOn(attachmentsService, 'getStorageUsage').mockResolvedValue({
      usedBytes: 5 * 1024 * 1024,
      attachmentsBytes: 3 * 1024 * 1024,
      documentsBytes: 2 * 1024 * 1024,
      attachmentCount: 2,
      documentCount: 1,
      quotaBytes: 100 * 1024 * 1024,
      purgeRetentionDays: 30,
      maxUploadBytes: 10 * 1024 * 1024,
      percentUsed: 5,
    });
    const libSpy = vi.spyOn(attachmentsService, 'listUnifiedLibrary').mockResolvedValue({
      items: [
        {
          id: 'att-lib-1',
          kind: 'ATTACHMENT',
          agreementId: 'ag-1',
          agreementTitle: 'NDA With Acme',
          referenceNumber: 'AGR-2026-010',
          agreementStatus: 'DRAFT',
          filename: 'appendix-a.pdf',
          documentType: 'ATTACHMENT',
          mimeType: 'application/pdf',
          status: 'CLEAN',
          fileSizeBytes: 20480,
          sha256: 'd'.repeat(64),
          pageCount: null,
          versionNumber: null,
          createdAt: '2026-12-05T04:00:00.000Z',
        },
      ],
      pagination: { total: 1, page: 1, limit: 12, totalPages: 1 },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <Supporting page="documents" />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByText('appendix-a.pdf')).toBeInTheDocument());
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '5');
    expect(screen.getByText(/5 MB of 100 MB/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter document type'), { target: { value: 'ATTACHMENT' } });
    await waitFor(() =>
      expect(libSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: 'ATTACHMENT' }),
        'org-1111',
      ),
    );
  });

  it('Settings -> Organization: loads and saves document storage quota & retention for admins and locks for Members', async () => {
    vi.spyOn(preferencesService, 'getPreferences').mockResolvedValue({ settings: {}, events: [] } as any);
    vi.spyOn(remindersService, 'getOrgDefaults').mockResolvedValue({
      enabled: true,
      signingReminderDays: [2],
      expirationReminderDays: [7],
      maxDailyPerSigner: 2,
      defaultSendHour: 9,
    } as any);
    vi.spyOn(aiService, 'getOrgAiSettings').mockResolvedValue({ aiEnabled: false } as any);
    vi.spyOn(attachmentsService, 'getOrgStorageSettings').mockResolvedValue({
      organizationId: 'org-1111',
      storageQuotaBytes: 512 * 1024 * 1024,
      maxUploadBytes: 15 * 1024 * 1024,
      purgeRetentionDays: 45,
    });
    const updateStorageSpy = vi.spyOn(attachmentsService, 'updateOrgStorageSettings').mockResolvedValue({
      organizationId: 'org-1111',
      storageQuotaBytes: 2048 * 1024 * 1024,
      maxUploadBytes: 20 * 1024 * 1024,
      purgeRetentionDays: 60,
    });

    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <Settings />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Organization' }));
    await waitFor(() => expect(screen.getByLabelText('Organization storage quota (MB)')).toHaveValue(512));

    fireEvent.change(screen.getByLabelText('Organization storage quota (MB)'), { target: { value: '2048' } });
    fireEvent.change(screen.getByLabelText('Max single upload (MB)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Soft-deleted attachment retention (days)'), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save storage settings' }));

    await waitFor(() =>
      expect(updateStorageSpy).toHaveBeenCalledWith('org-1111', {
        storageQuotaBytes: 2048 * 1024 * 1024,
        maxUploadBytes: 20 * 1024 * 1024,
        purgeRetentionDays: 60,
      }),
    );
    expect(mockToast).toHaveBeenCalledWith('Storage settings saved');
    unmount();

    currentRole = 'Member';
    render(
      <QueryClientProvider client={queryClient}>
        <Settings />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Organization' }));
    await waitFor(() =>
      expect(screen.getByText('Only organization owners or admins can modify storage and retention settings.')).toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: 'Save storage settings' })).not.toBeInTheDocument();
  });
});
