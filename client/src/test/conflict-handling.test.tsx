import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { Wizard } from '../pages/Wizard';
import { agreementsService } from '../services/agreementsService';
import { categoriesService } from '../services/categoriesService';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Mock routing & workspace
const mockNavigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mockNavigate,
  useBlocker: () => ({ status: 'idle', proceed: vi.fn(), reset: vi.fn() }),
}));

const mockToast = vi.fn();
vi.mock('../context/Workspace', () => ({
  useWorkspace: () => ({
    data: { org: 'test-org-123', categories: ['Master Services Agreement'], agreements: [] },
    update: vi.fn(),
    toast: mockToast,
    editAgreement: vi.fn(),
  }),
}));

describe('Wizard Conflict Resolution (All 3 Paths)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    vi.spyOn(categoriesService, 'getCategories').mockResolvedValue([
      { id: 'cat-1', name: 'Master Services Agreement', slug: 'msa', iconName: 'FileText', isSystemDefault: true },
    ]);
  });

  it('Path 1: "Keep my version" creates a new draft copy with suffixed title and does not overwrite server', async () => {
    const existingServer = {
      id: 'agr-conflict-1',
      title: 'Original Title',
      rowVersion: 2,
      clauses: [{ sectionNumber: '1.0', title: 'Scope', content: 'Server scope', isMandatory: true, displayOrder: 1 }],
      parties: [{ name: 'Alex', email: 'alex@agree2met.com', role: 'PRIMARY', signingSequence: 1 }],
      paymentTerms: { totalAmount: 1000, paymentSchedule: 'MILESTONE', milestones: [] },
    };

    vi.spyOn(agreementsService, 'isWriteReal').mockReturnValue(true);
    vi.spyOn(agreementsService, 'getAgreementById').mockResolvedValue(existingServer as any);
    const createSpy = vi.spyOn(agreementsService, 'createAgreement').mockResolvedValue({
      id: 'agr-copy-new',
      referenceNumber: 'A2M-2026-0099',
      title: 'Original Title (my changes)',
      rowVersion: 1,
    } as any);

    render(
      <QueryClientProvider client={queryClient}>
        <Wizard edit="agr-conflict-1" />
      </QueryClientProvider>
    );

    // Simulate autosave failure with 409
    vi.spyOn(agreementsService, 'autosaveAgreement').mockRejectedValueOnce({
      status: 409,
      code: 'CONCURRENT_MODIFICATION',
    });

    // Wait for initial agreement load
    await waitFor(() => {
      expect(screen.getByDisplayValue('Original Title')).toBeDefined();
    });

    // Change title locally to make it conflicting
    const titleInput = screen.getByDisplayValue('Original Title');
    fireEvent.change(titleInput, { target: { value: 'My Conflict Title' } });

    // Open conflict modal manually by triggering save that conflicts
    vi.spyOn(agreementsService, 'updateAgreement').mockRejectedValueOnce({
      status: 409,
      code: 'CONCURRENT_MODIFICATION',
    });

    const saveDraftBtn = screen.getByRole('button', { name: /save draft/i });
    fireEvent.click(saveDraftBtn);

    // Click "Keep my version as new draft"
    const keepBtn = await screen.findByRole('button', { name: /keep my version as new draft/i });
    fireEvent.click(keepBtn);

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'My Conflict Title (my changes)',
        }),
        expect.any(String),
        'test-org-123'
      );
    });

    // Success screen shows link to new draft copy
    await waitFor(() => {
      expect(screen.getByText(/A2M-2026-0099/i)).toBeDefined();
      expect(screen.getByRole('button', { name: /open new draft copy/i })).toBeDefined();
    });
  });

  it('Path 2: "Reload latest" requires explicit confirmation before discarding local changes', async () => {
    const existingServer = {
      id: 'agr-conflict-2',
      title: 'Server Version 2',
      rowVersion: 2,
      clauses: [{ sectionNumber: '1.0', title: 'Scope', content: 'Server scope v2', isMandatory: true, displayOrder: 1 }],
      parties: [{ name: 'Alex', email: 'alex@agree2met.com', role: 'PRIMARY', signingSequence: 1 }],
      paymentTerms: { totalAmount: 2000, paymentSchedule: 'MILESTONE', milestones: [] },
    };

    vi.spyOn(agreementsService, 'isWriteReal').mockReturnValue(true);
    const getByIdSpy = vi.spyOn(agreementsService, 'getAgreementById').mockResolvedValue(existingServer as any);

    render(
      <QueryClientProvider client={queryClient}>
        <Wizard edit="agr-conflict-2" />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Server Version 2')).toBeDefined();
    });

    // Trigger conflict
    vi.spyOn(agreementsService, 'updateAgreement').mockRejectedValueOnce({
      status: 409,
      code: 'CONCURRENT_MODIFICATION',
    });
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

    // Wait for the dialog to become accessible before interacting with it.
    const reloadBtn = await screen.findByRole('button', { name: /reload latest…/i });
    fireEvent.click(reloadBtn);

    // Confirmation step is displayed
    await waitFor(() => {
      expect(screen.getByText(/Confirm Discard & Reload/i)).toBeDefined();
      expect(screen.getByRole('button', { name: /discard local edits & reload/i })).toBeDefined();
    });

    // Confirm reload
    const confirmBtn = screen.getByRole('button', { name: /discard local edits & reload/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(getByIdSpy).toHaveBeenCalledTimes(2); // Initial + reload
      expect(mockToast).toHaveBeenCalledWith('Reloaded latest server version');
    });
  });

  it('Path 3: "Overwrite server version" requires explicit confirmation showing what will be lost', async () => {
    const existingServer = {
      id: 'agr-conflict-3',
      title: 'Server Version 3 (Will Be Overwritten)',
      rowVersion: 3,
      clauses: [{ sectionNumber: '1.0', title: 'Scope', content: 'Server scope v3', isMandatory: true, displayOrder: 1 }],
      parties: [{ name: 'Alex', email: 'alex@agree2met.com', role: 'PRIMARY', signingSequence: 1 }],
      paymentTerms: { totalAmount: 3000, paymentSchedule: 'MILESTONE', milestones: [] },
    };

    vi.spyOn(agreementsService, 'isWriteReal').mockReturnValue(true);
    vi.spyOn(agreementsService, 'getAgreementById').mockResolvedValue(existingServer as any);
    const updateSpy = vi.spyOn(agreementsService, 'updateAgreement').mockResolvedValue({
      id: 'agr-conflict-3',
      title: 'Overwriting Title',
      rowVersion: 4,
    } as any);

    render(
      <QueryClientProvider client={queryClient}>
        <Wizard edit="agr-conflict-3" />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Server Version 3 (Will Be Overwritten)')).toBeDefined();
    });

    // Trigger conflict
    vi.spyOn(agreementsService, 'updateAgreement').mockRejectedValueOnce({
      status: 409,
      code: 'CONCURRENT_MODIFICATION',
    });
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

    // Click "Overwrite server version…"
    const overwriteBtn = await screen.findByRole('button', { name: /overwrite server version…/i });
    fireEvent.click(overwriteBtn);

    // Confirmation screen shows what will be lost
    await waitFor(() => {
      expect(screen.getByText('Confirm Force Overwrite', { selector: 'span' })).toBeDefined();
      expect(screen.getByText(/What will be lost/i)).toBeDefined();
      expect(screen.getByText('Server Version 3 (Will Be Overwritten)', { selector: 'i' })).toBeDefined();
      expect(screen.getByRole('button', { name: /confirm force overwrite/i })).toBeDefined();
    });

    // Click confirm force overwrite
    const confirmOverwriteBtn = screen.getByRole('button', { name: /confirm force overwrite/i });
    fireEvent.click(confirmOverwriteBtn);

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        'agr-conflict-3',
        expect.objectContaining({
          expectedRowVersion: 3,
        }),
        'test-org-123'
      );
      expect(mockToast).toHaveBeenCalledWith('Server version overwritten with local edits');
    });
  });

  it('Autosave 409 conflict opens conflict modal cleanly via draftRef without throwing cur ReferenceError', async () => {
    const initialServer = {
      id: 'agr-autosave-conflict',
      title: 'Autosave Initial Title',
      rowVersion: 1,
      clauses: [{ sectionNumber: '1.0', title: 'Scope', content: 'Initial scope', isMandatory: true, displayOrder: 1 }],
      parties: [{ name: 'Alex', email: 'alex@agree2met.com', role: 'PRIMARY', signingSequence: 1 }],
      paymentTerms: { totalAmount: 1000, paymentSchedule: 'MILESTONE', milestones: [] },
    };

    vi.spyOn(agreementsService, 'isWriteReal').mockReturnValue(true);
    const getByIdSpy = vi
      .spyOn(agreementsService, 'getAgreementById')
      .mockResolvedValueOnce(initialServer as any)
      .mockResolvedValueOnce({ ...initialServer, rowVersion: 2, title: 'Updated Elsewhere' } as any);

    const autosaveSpy = vi.spyOn(agreementsService, 'autosaveAgreement').mockRejectedValueOnce({
      statusCode: 409,
      code: 'CONCURRENT_MODIFICATION',
    });

    render(
      <QueryClientProvider client={queryClient}>
        <Wizard edit="agr-autosave-conflict" />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Autosave Initial Title')).toBeDefined();
    });

    fireEvent.change(screen.getByDisplayValue('Autosave Initial Title'), {
      target: { value: 'Autosave Edited Title' },
    });

    await waitFor(
      () => {
        expect(autosaveSpy).toHaveBeenCalledTimes(1);
        expect(screen.getByText(/Conflict detected/i)).toBeDefined();
        expect(screen.getByText(/Concurrent Modification Conflict/i)).toBeDefined();
        expect(getByIdSpy).toHaveBeenCalledTimes(2);
      },
      { timeout: 6000 }
    );
  });

  it('Clean draft opened in edit mode does not trigger autosave', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const initialServer = {
        id: 'agr-clean-open',
        title: 'Clean Server Draft',
        rowVersion: 2,
        clauses: [{ sectionNumber: '1.0', title: 'Scope', content: 'Initial scope', isMandatory: true, displayOrder: 1 }],
        parties: [{ name: 'Alex', email: 'alex@agree2met.com', role: 'PRIMARY', signingSequence: 1 }],
        paymentTerms: { totalAmount: 1000, paymentSchedule: 'MILESTONE', milestones: [] },
      };

      vi.spyOn(agreementsService, 'isWriteReal').mockReturnValue(true);
      vi.spyOn(agreementsService, 'getAgreementById').mockResolvedValue(initialServer as any);
      const autosaveSpy = vi.spyOn(agreementsService, 'autosaveAgreement').mockResolvedValue({
        rowVersion: 3,
      } as any);

      render(
        <QueryClientProvider client={queryClient}>
          <Wizard edit="agr-clean-open" />
        </QueryClientProvider>
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue('Clean Server Draft')).toBeDefined();
      });

      await vi.advanceTimersByTimeAsync(5000);
      expect(autosaveSpy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('Dirty draft autosaves once and does not loop infinitely after rowVersion updates', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const initialServer = {
        id: 'agr-dirty-once',
        title: 'Initial Dirty Draft',
        rowVersion: 1,
        clauses: [{ sectionNumber: '1.0', title: 'Scope', content: 'Initial scope', isMandatory: true, displayOrder: 1 }],
        parties: [{ name: 'Alex', email: 'alex@agree2met.com', role: 'PRIMARY', signingSequence: 1 }],
        paymentTerms: { totalAmount: 1000, paymentSchedule: 'MILESTONE', milestones: [] },
      };

      vi.spyOn(agreementsService, 'isWriteReal').mockReturnValue(true);
      vi.spyOn(agreementsService, 'getAgreementById').mockResolvedValue(initialServer as any);
      const autosaveSpy = vi.spyOn(agreementsService, 'autosaveAgreement').mockResolvedValue({
        rowVersion: 2,
      } as any);

      render(
        <QueryClientProvider client={queryClient}>
          <Wizard edit="agr-dirty-once" />
        </QueryClientProvider>
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue('Initial Dirty Draft')).toBeDefined();
      });

      fireEvent.change(screen.getByDisplayValue('Initial Dirty Draft'), {
        target: { value: 'Edited Once Title' },
      });

      await vi.advanceTimersByTimeAsync(2500);
      await waitFor(() => {
        expect(autosaveSpy).toHaveBeenCalledTimes(1);
        expect(screen.getByText(/All changes saved/i)).toBeDefined();
      });

      // Advance well past another debounce window — rowVersion update must NOT re-trigger autosave
      await vi.advanceTimersByTimeAsync(5000);
      expect(autosaveSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Explicit Save draft cancels pending debounced autosave and preserves edits', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const initialServer = {
        id: 'agr-explicit-save',
        title: 'Before Explicit Save',
        rowVersion: 1,
        clauses: [{ sectionNumber: '1.0', title: 'Scope', content: 'Initial scope', isMandatory: true, displayOrder: 1 }],
        parties: [{ name: 'Alex', email: 'alex@agree2met.com', role: 'PRIMARY', signingSequence: 1 }],
        paymentTerms: { totalAmount: 1000, paymentSchedule: 'MILESTONE', milestones: [] },
      };

      vi.spyOn(agreementsService, 'isWriteReal').mockReturnValue(true);
      vi.spyOn(agreementsService, 'getAgreementById').mockResolvedValue(initialServer as any);
      const autosaveSpy = vi.spyOn(agreementsService, 'autosaveAgreement').mockResolvedValue({
        rowVersion: 99,
      } as any);
      const updateSpy = vi.spyOn(agreementsService, 'updateAgreement').mockResolvedValue({
        id: 'agr-explicit-save',
        title: 'Explicit Saved Title',
        rowVersion: 2,
      } as any);

      render(
        <QueryClientProvider client={queryClient}>
          <Wizard edit="agr-explicit-save" />
        </QueryClientProvider>
      );

      await waitFor(() => {
        expect(screen.getByDisplayValue('Before Explicit Save')).toBeDefined();
      });

      fireEvent.change(screen.getByDisplayValue('Before Explicit Save'), {
        target: { value: 'Explicit Saved Title' },
      });

      // Trigger explicit save before the 2s debounce fires
      await vi.advanceTimersByTimeAsync(500);
      fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

      await waitFor(() => {
        expect(updateSpy).toHaveBeenCalledWith(
          'agr-explicit-save',
          expect.objectContaining({
            title: 'Explicit Saved Title',
            expectedRowVersion: 1,
          }),
          'test-org-123'
        );
      });

      await vi.advanceTimersByTimeAsync(4000);
      expect(autosaveSpy).not.toHaveBeenCalled();
      expect(screen.getByDisplayValue('Explicit Saved Title')).toBeDefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
