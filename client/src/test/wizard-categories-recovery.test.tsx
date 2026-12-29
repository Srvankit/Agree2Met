import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  getDefaultDeadline,
  isPastDeadline,
  validateWizardStep,
} from '../components/workflow/wizardHelpers';
import { Wizard } from '../pages/Wizard';

const mockNavigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
  useBlocker: () => ({ status: 'idle', proceed: vi.fn(), reset: vi.fn() }),
}));

const mockGetCategories = vi.fn();
vi.mock('../services/categoriesService', () => ({
  categoriesService: {
    isReal: () => true,
    getCategories: (...args: unknown[]) => mockGetCategories(...args),
    getTemplateClauses: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../services/serviceMode', () => ({
  isServiceReal: () => true,
}));

vi.mock('../context/Workspace', () => ({
  useWorkspace: () => ({
    data: { org: '11111111-1111-4111-8111-111111111111', demoRole: 'OWNER', agreements: [] },
    toast: vi.fn(),
    pendingAiClause: null,
    clearPendingAiClause: vi.fn(),
    addAgreement: vi.fn(),
    editAgreement: vi.fn(),
  }),
}));

describe('Wizard default deadlines & missing-category recovery UX', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('defaults new deadlines to a future UTC date and rejects past dates on Step 0', () => {
    const fixedNow = new Date('2026-12-29T12:00:00.000Z');
    const def = getDefaultDeadline(30, fixedNow);
    expect(def).toBe('2027-01-28');
    expect(isPastDeadline(def, fixedNow)).toBe(false);
    expect(isPastDeadline('2026-12-15', fixedNow)).toBe(true);

    const err = validateWizardStep(
      {
        title: 'Test NDA',
        category: '',
        deadline: '2025-01-01',
        parties: [],
        clauses: [],
        milestones: [],
      },
      0,
    );
    expect(err).toMatch(/today or a future date/i);
  });

  it('shows empty-category recovery banner with Retry and Open Templates without fake Service Agreement fallback', async () => {
    mockGetCategories.mockResolvedValue([]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <Wizard />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/no agreement categories found/i);
    });
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /open templates/i })).toBeInTheDocument();
    expect(screen.queryByText('Service Agreement')).not.toBeInTheDocument();
  });
});
