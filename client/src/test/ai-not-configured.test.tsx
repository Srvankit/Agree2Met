import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AI } from '../pages/AI';
import { agreementsService } from '../services/agreementsService';
import { aiService } from '../services/aiService';
import * as serviceMode from '../services/serviceMode';

const mockNavigate = vi.fn();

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
  };
});

vi.mock('../context/Workspace', () => ({
  useWorkspace: () => ({
    data: {
      org: 'org-1111',
      orgName: 'Acme Corp',
      organization: { 'org-1111': 'Acme Corp' },
      profile: { name: 'Owner', email: 'owner@acme.com' },
      agreements: [],
      conversations: [],
      notifications: [],
      demoRole: 'OWNER',
    },
    user: { id: 'usr-real-1', email: 'owner@acme.com', role: 'OWNER' },
    update: vi.fn(),
    toast: vi.fn(),
    aiLaunchRequest: null,
    clearAiLaunchRequest: vi.fn(),
    setPendingAiClause: vi.fn(),
  }),
}));

describe('AI Assistant not-configured state when AI_PROVIDER=off (12B.4)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    aiService.clearCache();
  });

  it('displays clear not configured notice and disables AI submission when providerConfigured=false', async () => {
    vi.spyOn(serviceMode, 'isServiceReal').mockReturnValue(true);
    vi.spyOn(agreementsService, 'getAgreements').mockResolvedValue({ agreements: [] } as any);
    vi.spyOn(aiService, 'listConversations').mockResolvedValue({
      items: [],
      hasMore: false,
      nextCursor: null,
    });
    vi.spyOn(aiService, 'getOrgAiSettings').mockResolvedValue({
      organizationId: 'org-1111',
      aiEnabled: true,
      providerConfigured: false,
      enabledBy: 'usr-real-1',
      enabledAt: '2026-12-14T00:00:00.000Z',
      dataNoticeVersion: 'v1',
      disclaimer: 'Informational only.',
      privacyNotice: 'Contact details redacted.',
      limits: { userPerHour: 20, orgPerDay: 200, maxInputChars: 60000 },
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <AI />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('ai-not-configured-banner')).toBeInTheDocument();
    });
    expect(screen.getByText(/AI Assistant is not configured on this server/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Message AI assistant')).toBeDisabled();
    expect(screen.getByRole('button', { name: /Send/i })).toBeDisabled();
  });
});
