import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Signing } from '@/pages/Signing';
import { Templates } from '@/pages/Templates';
import { Wizard } from '@/pages/Wizard';
import { signingService } from '@/services/signingService';
import { categoriesService } from '@/services/categoriesService';
import { ApiError } from '@/services/api';

const mockNavigate = vi.fn();
const mockToast = vi.fn();
const mockUpdate = vi.fn();
let mockWorkspaceState: any = {};

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<any>('@tanstack/react-router');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useBlocker: () => ({ status: 'idle', proceed: vi.fn(), reset: vi.fn() }),
    Link: ({ children, to, ...props }: any) => (
      <a href={to} {...props}>
        {children}
      </a>
    ),
  };
});

vi.mock('@/context/Workspace', () => ({
  useWorkspace: () => mockWorkspaceState,
}));

const baseReadySession = {
  participantId: 'p-1',
  name: 'Jordan Lee',
  email: 'jordan@northwind.example',
  role: 'SIGNER',
  status: 'VIEWED',
  agreementStatus: 'AWAITING_SIGNATURES',
  signingSequence: 1,
  hasConsented: false,
  hasSigned: false,
  finalizingDocument: false,
  contentHash: 'abc123hash',
  attachments: [],
  document: {
    id: 'ag-101',
    referenceNumber: 'A2M-2026-101',
    title: 'Master Services Agreement',
    clauses: [
      { id: 'c1', sectionNumber: '1.0', title: 'Scope', content: 'Deliver design work.', displayOrder: 1 },
    ],
    parties: [{ id: 'p-1', name: 'Jordan Lee', role: 'SIGNER', status: 'VIEWED' }],
  },
  consentText: 'I consent to transact electronically and to apply my electronic signature to this document.',
  identityNotice: 'Signer identity is established by access to the invitation sent to their email address.',
  signatureRecordNotice: 'This is a basic electronic signature record, not a certificate-based digital signature.',
};

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe('UI Phase 7 — External Signing Portal & Template Library', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mockNavigate.mockClear();
    mockToast.mockClear();
    mockUpdate.mockClear();
    mockWorkspaceState = {
      data: { org: 'org-acme', categories: ['NDA', 'Service Agreement'], agreements: [] },
      user: { id: 'usr-1', role: 'ADMIN' },
      toast: mockToast,
      update: mockUpdate,
      editAgreement: vi.fn(),
    };
  });

  it('renders anti-enumeration invalid link state without exposing raw tokens or /app/* links', async () => {
    const rawToken = 'secret-raw-token-value-999';
    vi.spyOn(signingService, 'openSigning').mockRejectedValue(
      new ApiError('Not found', 404, 'INVALID_LINK'),
    );

    const { container } = wrap(<Signing token={rawToken} />);

    await waitFor(() => {
      expect(screen.getByText('Link unavailable')).toBeInTheDocument();
    });
    expect(container.textContent).not.toContain(rawToken);
    expect(container.innerHTML).not.toContain('/app/');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('renders expired, waiting, rate-limited, and network error states cleanly', async () => {
    vi.spyOn(signingService, 'openSigning')
      .mockRejectedValueOnce(new ApiError('Expired', 410, 'INVITATION_EXPIRED'))
      .mockRejectedValueOnce(
        new ApiError('Waiting', 409, 'WAITING_FOR_PREVIOUS_SIGNER', [
          { currentSignerSequence: 1, signingSequence: 2, agreementTitle: 'Seq NDA' },
        ]),
      )
      .mockRejectedValueOnce(new ApiError('Too many attempts', 429, 'ACCESS_CODE_LOCKED'))
      .mockRejectedValueOnce(new ApiError('Offline', 0, 'NETWORK_ERROR'));

    const view = wrap(<Signing token="t1" />);
    await waitFor(() => expect(screen.getByText('Signing link expired')).toBeInTheDocument());
    view.unmount();

    const view2 = wrap(<Signing token="t2" />);
    await waitFor(() => expect(screen.getByText('Waiting for previous signer')).toBeInTheDocument());
    expect(screen.getByText(/Current step 1/i)).toBeInTheDocument();
    view2.unmount();

    const view3 = wrap(<Signing token="t3" />);
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Too many attempts' })).toBeInTheDocument(),
    );
    view3.unmount();

    wrap(<Signing token="t4" />);
    await waitFor(() => expect(screen.getByText('Connection error')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
  });

  it('gates access-code sessions and rejects invalid codes without bypassing', async () => {
    const openSpy = vi
      .spyOn(signingService, 'openSigning')
      .mockResolvedValueOnce({
        ...baseReadySession,
        requiresAccessCode: true,
        partyName: 'Jordan Lee',
        agreementTitle: 'Locked MSA',
      })
      .mockRejectedValueOnce(new ApiError('Invalid access code.', 401, 'UNAUTHORIZED'))
      .mockResolvedValueOnce(baseReadySession);

    wrap(<Signing token="tok-code" />);

    await waitFor(() => expect(screen.getByText('Enter access code')).toBeInTheDocument());
    const input = screen.getByLabelText(/Access code/i);
    fireEvent.change(input, { target: { value: '0000' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify & Open Document/i }));

    await waitFor(() => expect(screen.getByText('Invalid access code.')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/Access code/i), { target: { value: '9876' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify & Open Document/i }));

    await waitFor(() => expect(screen.getByText('Master Services Agreement')).toBeInTheDocument());
    expect(openSpy).toHaveBeenLastCalledWith('tok-code', '9876');
  });

  it('enforces un-preselected consent, signature validation, hash check, and zero fabricated compliance claims', async () => {
    vi.spyOn(signingService, 'openSigning').mockResolvedValue(baseReadySession);
    const consentSpy = vi
      .spyOn(signingService, 'giveConsent')
      .mockResolvedValue({ success: true, consentedAt: new Date().toISOString() });
    const signSpy = vi.spyOn(signingService, 'signDocument').mockResolvedValue({
      success: true,
      status: 'PARTIALLY_SIGNED',
      signedAt: new Date().toISOString(),
    });

    const { container } = wrap(<Signing token="tok-sign" />);

    await waitFor(() => expect(screen.getByText('Master Services Agreement')).toBeInTheDocument());
    expect(container.textContent).not.toMatch(/eIDAS|ESIGN|UETA|SOC 2|ISO 27001|HIPAA/i);

    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).not.toBeChecked();
    const reviewBtn = screen.getByRole('button', { name: /Review document/i });
    expect(reviewBtn).toBeDisabled();

    fireEvent.click(checkbox);
    expect(reviewBtn).toBeEnabled();
    fireEvent.click(reviewBtn);

    await waitFor(() => expect(consentSpy).toHaveBeenCalledWith('tok-sign'));
    await waitFor(() => expect(screen.getByText('Document review')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Continue to signature/i }));

    await waitFor(() => expect(screen.getByText('Apply your electronic signature')).toBeInTheDocument());
    // Switch to Type mode
    fireEvent.click(screen.getByRole('button', { name: /Switch to typed signature/i }));
    const confirmBtn = screen.getByRole('button', { name: /Confirm & sign/i });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Type your full name/i), { target: { value: 'J' } });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Type your full name/i), { target: { value: 'Jordan Lee' } });
    expect(confirmBtn).toBeEnabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(signSpy).toHaveBeenCalledWith({
        token: 'tok-sign',
        signatureType: 'TYPED',
        typedName: 'Jordan Lee',
        signatureData: undefined,
        documentHash: 'abc123hash',
      });
    });

    // Partially signed -> must NOT expose Download Executed PDF
    await waitFor(() => expect(screen.getByText('Signature Recorded')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Download Executed PDF/i })).not.toBeInTheDocument();
  });

  it('Templates library loads real categories, omits missing counts, enforces RBAC, and avoids localStorage', async () => {
    vi.spyOn(categoriesService, 'isReal').mockReturnValue(true);
    vi.spyOn(categoriesService, 'getCategories').mockResolvedValue([
      {
        id: 'cat-sys',
        name: 'Mutual NDA',
        slug: 'mutual-nda',
        iconName: 'FileText',
        isSystemDefault: true,
        _count: { templateClauses: 3 },
      },
      {
        id: 'cat-org',
        name: 'Custom Vendor Retainer',
        slug: 'custom-vendor-retainer',
        iconName: 'FileText',
        isSystemDefault: false,
      },
    ]);

    wrap(<Templates />);

    await waitFor(() => expect(screen.getByText('Mutual NDA')).toBeInTheDocument());
    expect(screen.getByText('3 starter clauses')).toBeInTheDocument();
    expect(screen.getByText('Custom Vendor Retainer')).toBeInTheDocument();
    // Missing _count must be omitted, never fabricated as 0
    expect(screen.queryByText(/0 starter/i)).not.toBeInTheDocument();
    // System default has no actions menu; org category has actions menu for ADMIN
    expect(screen.queryByLabelText('Actions for Mutual NDA')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Actions for Custom Vendor Retainer')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Use category/i })[0]!);
    expect(mockNavigate).toHaveBeenCalledWith({
      to: '/app/new',
      search: { categoryId: 'cat-sys' },
    });
    expect(localStorage.length).toBe(0);
  });

  it('Templates library hides New category & Edit/Delete menus for VIEWER role', async () => {
    mockWorkspaceState = {
      ...mockWorkspaceState,
      user: { id: 'usr-v', role: 'VIEWER' },
    };
    vi.spyOn(categoriesService, 'isReal').mockReturnValue(true);
    vi.spyOn(categoriesService, 'getCategories').mockResolvedValue([
      {
        id: 'cat-org',
        name: 'Custom Vendor Retainer',
        slug: 'custom-vendor-retainer',
        iconName: 'FileText',
        isSystemDefault: false,
      },
    ]);

    wrap(<Templates />);

    await waitFor(() => expect(screen.getByText('Custom Vendor Retainer')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /New category/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Actions for Custom Vendor Retainer')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Use category/i })).not.toBeInTheDocument();
  });

  it('Wizard prompts before applying template categoryId when an unsaved draft already exists', async () => {
    localStorage.setItem(
      'agree2met-wizard',
      JSON.stringify({
        title: 'Existing Unsaved Draft',
        category: 'Service Agreement',
        description: 'Work in progress',
        deadline: '2026-12-20',
        signingOrder: 'PARALLEL',
        parties: [
          { name: 'Alex', email: 'alex@agree2met.com', role: 'PRIMARY', signOrder: 1, signed: false },
          { name: '', email: '', role: 'COUNTERPARTY', signOrder: 2, signed: false },
        ],
        clauses: [{ sectionNumber: '1.0', title: 'My Clause', text: 'Keep me.', isMandatory: true }],
        milestones: [{ title: 'Done', amount: 100 }],
        paymentType: 'MILESTONE',
        value: 100,
        rowVersion: 1,
        status: 'Draft',
        audit: [],
        files: [],
        reminders: [],
        versions: [],
        archived: false,
      }),
    );

    vi.spyOn(categoriesService, 'getCategories').mockResolvedValue([
      { id: 'cat-nda', name: 'Mutual NDA', slug: 'mutual-nda', iconName: 'FileText', isSystemDefault: true },
    ]);
    vi.spyOn(categoriesService, 'getTemplateClauses').mockResolvedValue([
      {
        id: 'tc-1',
        sectionNumber: '1.0',
        title: 'Confidentiality',
        content: 'New starter clause.',
        isMandatory: true,
        displayOrder: 1,
      },
    ]);

    wrap(<Wizard categoryId="cat-nda" />);

    await waitFor(() => {
      expect(screen.getByText('Existing unsaved draft found')).toBeInTheDocument();
    });
    expect(screen.getByDisplayValue('Existing Unsaved Draft')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Keep existing draft/i }));
    await waitFor(() => {
      expect(screen.queryByText('Existing unsaved draft found')).not.toBeInTheDocument();
    });
    expect(screen.getByDisplayValue('Existing Unsaved Draft')).toBeInTheDocument();
  });
});
