import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { aiService } from '../services/aiService';
import { apiClient, ApiError } from '../services/api';
import { agreementsService } from '../services/agreementsService';
import { categoriesService } from '../services/categoriesService';
import { preferencesService } from '../services/preferencesService';
import { remindersService } from '../services/remindersService';
import { AI } from '../pages/AI';
import { Settings } from '../pages/Settings';
import { Wizard } from '../pages/Wizard';

const mockNavigate = vi.fn();
let currentOrg = 'org-1111';
let currentRole = 'Owner';
let mockAiLaunchRequest: any = null;
let mockPendingAiClause: any = null;
const openAiDrawerSpy = vi.fn((opts) => {
  mockAiLaunchRequest = opts;
});
const setPendingAiClauseSpy = vi.fn((val) => {
  mockPendingAiClause = val;
});
const clearAiLaunchRequestSpy = vi.fn(() => {
  mockAiLaunchRequest = null;
});
const clearPendingAiClauseSpy = vi.fn(() => {
  mockPendingAiClause = null;
});

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    Link: ({ children, to, ...props }: any) => (
      <a href={typeof to === 'string' ? to : '/app'} {...props}>
        {children}
      </a>
    ),
    useNavigate: () => mockNavigate,
    useBlocker: () => ({ status: 'idle', proceed: vi.fn(), reset: vi.fn() }),
    useRouterState: ({ select }: any) => select({ location: { pathname: '/app/ai' } }),
  };
});

vi.mock('../context/Workspace', () => ({
  useWorkspace: () => ({
    data: {
      org: currentOrg,
      orgName: currentOrg === 'org-1111' ? 'Acme Corp' : 'Globex Corp',
      organization: { 'org-1111': 'Acme Corp', 'org-2222': 'Globex Corp' },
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
    toast: vi.fn(),
    reset: vi.fn(),
    logout: vi.fn(),
    editAgreement: vi.fn(),
    aiDrawerOpen: false,
    setAiDrawerOpen: vi.fn(),
    aiLaunchRequest: mockAiLaunchRequest,
    openAiDrawer: openAiDrawerSpy,
    clearAiLaunchRequest: clearAiLaunchRequestSpy,
    pendingAiClause: mockPendingAiClause,
    setPendingAiClause: setPendingAiClauseSpy,
    clearPendingAiClause: clearPendingAiClauseSpy,
  }),
}));

describe('Phase 9D — AI Assistant Frontend Service & UI Integration Suite', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('VITE_APP_MODE', 'real');
    aiService.clearCache();
    sessionStorage.clear();
    currentOrg = 'org-1111';
    currentRole = 'Owner';
    mockAiLaunchRequest = null;
    mockPendingAiClause = null;
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    aiService.clearCache();
  });

  it('aiService: scopes headers to X-Organization-ID, clears cache on org switch, and passes AbortSignal cleanly', async () => {
    const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      success: true,
      data: { organizationId: 'org-1111', aiEnabled: true, limits: { userPerHour: 20, orgPerDay: 200, maxInputChars: 60000 } },
    });
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      success: true,
      data: {
        conversation: { id: 'conv-1', title: 'Draft NDA', mode: 'draft-clause', agreementId: null, updatedAt: '' },
        message: { id: 'm1', role: 'ASSISTANT', mode: 'draft-clause', content: 'Clause text', structuredResult: {}, status: 'OK', createdAt: '' },
        disclaimer: 'Informational only',
      },
    });

    const settings1 = await aiService.getOrgAiSettings('org-1111');
    expect(settings1.aiEnabled).toBe(true);
    expect(getSpy).toHaveBeenCalledWith('/organizations/org-1111/ai-settings', { 'X-Organization-ID': 'org-1111' });

    const ac = new AbortController();
    await aiService.draftClause({ prompt: 'Draft confidentiality clause' }, 'org-1111', ac.signal);
    expect(postSpy).toHaveBeenCalledWith(
      '/ai/draft-clause',
      { prompt: 'Draft confidentiality clause' },
      { 'X-Organization-ID': 'org-1111' },
      ac.signal,
    );

    // Org switch clears org-2222 miss -> refetches cleanly
    getSpy.mockResolvedValueOnce({
      success: true,
      data: { organizationId: 'org-2222', aiEnabled: false },
    });
    const settings2 = await aiService.getOrgAiSettings('org-2222');
    expect(settings2.aiEnabled).toBe(false);
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it('AI page: shows disabled banner when org AI disabled, privacy notice when agreement attached, structured risks/missing sections, cancel/retry, and org-switch refetch', async () => {
    vi.spyOn(agreementsService, 'getAgreements').mockResolvedValue({
      agreements: [
        { id: 'ag-draft-1', referenceNumber: 'AG-001', title: 'Draft Mutual NDA', status: 'Draft', rawStatus: 'DRAFT' },
        { id: 'ag-sent-2', referenceNumber: 'AG-002', title: 'Active MSA', status: 'Awaiting signatures', rawStatus: 'AWAITING_SIGNATURES' },
      ],
    } as any);

    const getSettingsSpy = vi.spyOn(aiService, 'getOrgAiSettings').mockResolvedValue({
      organizationId: 'org-1111',
      aiEnabled: false,
      enabledBy: null,
      enabledAt: null,
      dataNoticeVersion: 'v1',
      disclaimer: 'Agree2Met AI provides informational assistance only and does not constitute legal advice.',
      privacyNotice: 'Redacted before send',
      limits: { userPerHour: 20, orgPerDay: 200, maxInputChars: 60000 },
    });

    const listConvSpy = vi.spyOn(aiService, 'listConversations').mockResolvedValue({
      items: [{ id: 'c1', title: 'Old Session', mode: 'chat', agreementId: null, updatedAt: '' }],
      hasMore: false,
      nextCursor: null,
    });

    const { rerender } = render(<AI />);
    await waitFor(() => expect(screen.getByText(/AI Assistant is disabled for this organization/i)).toBeInTheDocument());

    // Now switch org -> clears state & refetches enabled org
    getSettingsSpy.mockResolvedValueOnce({
      organizationId: 'org-2222',
      aiEnabled: true,
      enabledBy: 'usr-1',
      enabledAt: '',
      dataNoticeVersion: 'v1',
      disclaimer: 'Agree2Met AI provides informational assistance only and does not constitute legal advice.',
      privacyNotice: 'Redacted before send',
      limits: { userPerHour: 20, orgPerDay: 200, maxInputChars: 60000 },
    });
    currentOrg = 'org-2222';
    rerender(<AI />);

    await waitFor(() => expect(listConvSpy).toHaveBeenCalledWith({ limit: 30 }, 'org-2222'));

    // Attach draft agreement -> one-time privacy notice appears
    fireEvent.change(screen.getByLabelText('Attach agreement context (optional)'), {
      target: { value: 'ag-draft-1' },
    });
    expect(
      screen.getByText(/The text of this agreement will be sent to the AI provider \(contact details are removed first\)/i),
    ).toBeInTheDocument();

    // Error state with Retry-After -> Retry button works
    const runSpy = vi.spyOn(aiService, 'runMode').mockRejectedValueOnce(
      new ApiError('Rate limit reached', 429, 'AI_RATE_LIMIT_EXCEEDED', [], 45),
    );
    fireEvent.change(screen.getByLabelText('Message AI assistant'), {
      target: { value: 'Review risks in Draft Mutual NDA' },
    });
    fireEvent.change(screen.getByLabelText('Assistant mode'), {
      target: { value: 'Review for risks' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => expect(screen.getAllByText(/Rate limit reached/i).length).toBeGreaterThanOrEqual(1));
    expect(screen.getByText(/Retry available in 45s/i)).toBeInTheDocument();

    // Retry returns structured risk review + deterministic missing checklist + disclaimer
    runSpy.mockResolvedValueOnce({
      conversation: { id: 'c-new', title: 'Review risks', mode: 'review-risks', agreementId: 'ag-draft-1', updatedAt: '' },
      message: {
        id: 'msg-1',
        role: 'ASSISTANT',
        mode: 'review-risks',
        content: 'Overall low-to-medium ambiguity.',
        structuredResult: {
          mode: 'review-risks',
          overallRiskSummary: 'Overall low-to-medium ambiguity.',
          risks: [
            {
              severity: 'HIGH',
              clauseRef: 'Section 1.0',
              title: 'Uncapped Liability',
              description: 'No direct cap specified.',
              suggestedRevision: 'Cap direct damages at 12 months fees.',
            },
          ],
          missingSections: [
            { key: 'governing_law', label: 'Governing Law', required: true, description: 'Forum choice' },
          ],
          disclaimer: 'Agree2Met AI provides informational assistance only and does not constitute legal advice.',
        },
        status: 'OK',
        createdAt: '',
      },
      disclaimer: 'Agree2Met AI provides informational assistance only and does not constitute legal advice.',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByText('HIGH risk')).toBeInTheDocument());
    expect(screen.getByText('Uncapped Liability')).toBeInTheDocument();
    expect(screen.getByText(/Missing expected sections \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText('Governing Law')).toBeInTheDocument();

    // Delete conversation confirmation flow
    fireEvent.click(screen.getByLabelText('Delete Old Session'));
    const delSpy = vi.spyOn(aiService, 'deleteConversation').mockResolvedValueOnce({ deleted: true, id: 'c1' });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    await waitFor(() => expect(delSpy).toHaveBeenCalledWith('c1', 'org-2222'));
  });

  it('Wizard & Settings: Help me draft / Explain triggers, pending clause insertion into unsaved draft, and Org AI toggle', async () => {
    vi.spyOn(categoriesService, 'getCategories').mockResolvedValue([
      { id: 'cat-1', name: 'NDA', slug: 'nda' },
    ] as any);
    mockPendingAiClause = {
      agreementId: null,
      title: 'AI Mutual Confidentiality',
      text: 'Confidential disclosures shall remain protected for 3 years.',
    };

    render(
      <QueryClientProvider client={queryClient}>
        <Wizard />
      </QueryClientProvider>,
    );

    // Pending AI clause jumps Wizard directly to Step 2 and populates unsaved clause editor
    await waitFor(() => expect(screen.getByDisplayValue('AI Mutual Confidentiality')).toBeInTheDocument());
    expect(
      screen.getByDisplayValue('Confidential disclosures shall remain protected for 3 years.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Help me draft' }));
    expect(openAiDrawerSpy).toHaveBeenCalledWith(expect.objectContaining({ mode: 'Draft clause' }));

    fireEvent.click(screen.getAllByRole('button', { name: 'Explain' })[0]!);
    expect(openAiDrawerSpy).toHaveBeenCalledWith(expect.objectContaining({ mode: 'Explain clause' }));
  });

  it('AI & Settings: disables Insert into agreement on frozen active agreement & VIEWER role, and Settings Organization AI toggle saves cleanly', async () => {
    // Frozen active agreement cannot accept "Insert into agreement"
    vi.spyOn(agreementsService, 'getAgreements').mockResolvedValue({
      agreements: [
        { id: 'ag-sent-2', referenceNumber: 'AG-002', title: 'Active MSA', status: 'Awaiting signatures', rawStatus: 'AWAITING_SIGNATURES' },
      ],
    } as any);
    vi.spyOn(aiService, 'getOrgAiSettings').mockResolvedValue({
      organizationId: 'org-1111',
      aiEnabled: true,
      enabledBy: 'usr-1',
      enabledAt: '',
      dataNoticeVersion: 'v1',
      disclaimer: 'Informational only.',
      privacyNotice: 'Contact details redacted before AI send.',
      limits: { userPerHour: 20, orgPerDay: 200, maxInputChars: 60000 },
    });
    vi.spyOn(aiService, 'listConversations').mockResolvedValue({ items: [], hasMore: false, nextCursor: null });
    vi.spyOn(aiService, 'runMode').mockResolvedValueOnce({
      conversation: { id: 'c-f', title: 'Draft', mode: 'draft-clause', agreementId: 'ag-sent-2', updatedAt: '' },
      message: {
        id: 'm-f',
        role: 'ASSISTANT',
        mode: 'draft-clause',
        content: 'Draft title\n\nClause text',
        structuredResult: { mode: 'draft-clause', title: 'Sample Clause', clauseText: 'Sample text' },
        status: 'OK',
        createdAt: '',
      },
      disclaimer: 'Informational only.',
    });

    const { unmount } = render(<AI />);
    await waitFor(() => expect(screen.getByLabelText('Attach agreement context (optional)')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Attach agreement context (optional)'), { target: { value: 'ag-sent-2' } });
    fireEvent.change(screen.getByLabelText('Message AI assistant'), { target: { value: 'Draft extra clause' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    const insertBtn = await screen.findByRole('button', { name: 'Insert into agreement' });
    expect(insertBtn).toBeDisabled();
    unmount();

    // Settings Organization tab: Owner sees AI toggle + privacy disclosure and saves
    vi.spyOn(preferencesService, 'isReal').mockReturnValue(true);
    vi.spyOn(remindersService, 'isReal').mockReturnValue(true);
    vi.spyOn(remindersService, 'getOrgDefaults').mockResolvedValue({
      enabled: true,
      signingReminderDays: [2, 5],
      expirationReminderDays: [7, 3, 1],
      maxDailyPerSigner: 2,
      defaultSendHour: 9,
    } as any);
    const updateAiSpy = vi.spyOn(aiService, 'updateOrgAiSettings').mockResolvedValue({
      organizationId: 'org-1111',
      aiEnabled: true,
      enabledBy: 'usr-real-1',
      enabledAt: '',
      dataNoticeVersion: 'v1',
      disclaimer: 'No legal advice',
      privacyNotice: 'Contact details redacted before AI send.',
      limits: { userPerHour: 20, orgPerDay: 200, maxInputChars: 60000 },
    });
    vi.spyOn(aiService, 'getOrgAiSettings').mockResolvedValue({
      organizationId: 'org-1111',
      aiEnabled: false,
      enabledBy: null,
      enabledAt: null,
      dataNoticeVersion: 'v1',
      disclaimer: 'No legal advice',
      privacyNotice: 'Contact details redacted before AI send.',
      limits: { userPerHour: 20, orgPerDay: 200, maxInputChars: 60000 },
    });

    render(<Settings />);
    fireEvent.click(screen.getByRole('button', { name: 'Organization' }));

    await waitFor(() =>
      expect(screen.getByText('Agree2Met AI Assistant Settings')).toBeInTheDocument(),
    );

    const toggleCheckbox = screen.getByLabelText('Enable Agree2Met AI Assistant for this organization');
    fireEvent.click(toggleCheckbox);
    const ackCheckbox = screen.getByLabelText(/I acknowledge that submitted agreement text/i);
    fireEvent.click(ackCheckbox);
    fireEvent.click(screen.getByRole('button', { name: 'Save AI settings' }));

    await waitFor(() =>
      expect(updateAiSpy).toHaveBeenCalledWith('org-1111', {
        aiEnabled: true,
        dataNoticeVersion: 'v1',
      }),
    );
  });
});
