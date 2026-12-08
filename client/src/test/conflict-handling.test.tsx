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

    // Modal should now be open
    await waitFor(() => {
      expect(screen.getByText(/Concurrent Modification Conflict/i)).toBeDefined();
    });

    // Click "Keep my version as new draft"
    const keepBtn = screen.getByRole('button', { name: /keep my version as new draft/i });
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

    await waitFor(() => {
      expect(screen.getByText(/Concurrent Modification Conflict/i)).toBeDefined();
    });

    // Click "Reload latest…"
    const reloadBtn = screen.getByRole('button', { name: /reload latest…/i });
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

    await waitFor(() => {
      expect(screen.getByText(/Concurrent Modification Conflict/i)).toBeDefined();
    });

    // Click "Overwrite server version…"
    const overwriteBtn = screen.getByRole('button', { name: /overwrite server version…/i });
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
});
