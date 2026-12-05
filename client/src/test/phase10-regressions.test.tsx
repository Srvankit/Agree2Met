import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { mapPartyForApi, mapPaymentSchedule } from '../pages/Wizard';
import { WorkspaceProvider, useWorkspace } from '../context/Workspace';
import { authService } from '../services/authService';
import { aiService } from '../services/aiService';
import { apiClient } from '../services/api';

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    Link: ({ children, to, ...props }: any) => (
      <a href={typeof to === 'string' ? to : '/app'} {...props}>
        {children}
      </a>
    ),
    useRouter: () => ({ navigate: vi.fn() }),
    useNavigate: () => vi.fn(),
  };
});

function OrgProbe() {
  const { data, user } = useWorkspace() as any;
  return (
    <div>
      <span data-testid="org-id">{data.org}</span>
      <span data-testid="user-email">{user?.email || 'none'}</span>
    </div>
  );
}

describe('Phase 11.0 Item 6 — Client Regression Tests for Phase 10 E2E Defects', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('Wizard party role/type mapping & payment schedule normalization avoid invalid backend enum values', () => {
    expect(mapPartyForApi({ name: 'Alice', email: 'ALICE@EXAMPLE.COM', role: 'PRIMARY', signOrder: 1 }, 0)).toMatchObject({
      role: 'SIGNER',
      partyType: 'INTERNAL',
      email: 'alice@example.com',
      signingSequence: 1,
    });
    expect(mapPartyForApi({ name: 'Bob', email: 'bob@example.com', role: 'COUNTERPARTY', signOrder: 2 }, 1)).toMatchObject({
      role: 'SIGNER',
      partyType: 'COUNTERPARTY',
      signingSequence: 2,
    });
    expect(mapPartyForApi({ name: 'Carol', email: 'carol@example.com', role: 'REVIEWER' }, 2)).toMatchObject({
      role: 'REVIEWER',
      partyType: 'COUNTERPARTY',
    });
    expect(mapPartyForApi({ name: 'Eve', email: 'eve@example.com', role: 'VIEWER' }, 3)).toMatchObject({
      role: 'VIEWER',
      partyType: 'COUNTERPARTY',
    });

    expect(mapPaymentSchedule('FIXED')).toBe('LUMP_SUM');
    expect(mapPaymentSchedule('LUMP_SUM')).toBe('LUMP_SUM');
    expect(mapPaymentSchedule('MONTHLY')).toBe('MONTHLY');
    expect(mapPaymentSchedule('MILESTONE')).toBe('MILESTONE');
  });

  it('WorkspaceProvider in real-auth mode scrubs stale demo org ID ("studio") and propagates real session organization UUID', async () => {
    localStorage.setItem('agree2met-demo-v4', JSON.stringify({ _version: 4, org: 'studio', orgName: 'Studio Collective', agreements: [] }));
    const realOrgId = '11111111-2222-3333-4444-555555555555';
    vi.spyOn(authService, 'getSession').mockResolvedValueOnce({
      id: 'usr-real-1',
      name: 'Alex Morgan',
      email: 'alex@agree2met.com',
      role: 'OWNER',
      organizations: [{ id: realOrgId, name: 'Acme Corporation' }],
    } as any);

    render(
      <QueryClientProvider client={queryClient}>
        <WorkspaceProvider>
          <OrgProbe />
        </WorkspaceProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('org-id')).toHaveTextContent(realOrgId));
    expect(screen.getByTestId('org-id').textContent).not.toBe('studio');
    expect(screen.getByTestId('user-email')).toHaveTextContent('alex@agree2met.com');
  });

  it('aiService forwards AbortSignal as post arg 4 while keeping HTTP headers restricted to X-Organization-ID', async () => {
    const ac = new AbortController();
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      success: true,
      data: {
        conversation: { id: 'conv-1' },
        message: { id: 'msg-1', role: 'ASSISTANT', content: 'Explained' },
      },
    });

    await aiService.explainClause(
      { clauseText: 'Confidentiality for 3 years.' },
      '00000000-0000-0000-0000-000000000999',
      ac.signal,
    );

    expect(postSpy).toHaveBeenCalledWith(
      '/ai/explain-clause',
      { clauseText: 'Confidentiality for 3 years.' },
      { 'X-Organization-ID': '00000000-0000-0000-0000-000000000999' },
      ac.signal,
    );
  });
});
