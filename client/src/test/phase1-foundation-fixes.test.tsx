import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { agreementsService } from '@/services/agreementsService';
import { signingService } from '@/services/signingService';
import { Signing } from '@/pages/Signing';

const mockNavigate = vi.fn();

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<any>('@tanstack/react-router');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    Link: ({ children, to, ...props }: any) => (
      <a href={to} {...props}>
        {children}
      </a>
    ),
  };
});

describe('UI Phase 1 — Foundation & P0 Functional Regression Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockNavigate.mockClear();
  });

  it('restores missing CSS module classes (.label, .split, .rowActions, .centerActions) in pages.module.css', () => {
    const pagesCss = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/pages.module.css'), 'utf8');
    expect(pagesCss).toMatch(/\.label\{/);
    expect(pagesCss).toMatch(/\.split\{/);
    expect(pagesCss).toMatch(/\.rowActions\{/);
    expect(pagesCss).toMatch(/\.centerActions\{/);
  });

  it('Wizard uses sendAgreementForSignature and enforces finalization confirmation guard', () => {
    const wizardSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/Wizard.jsx'), 'utf8');
    expect(wizardSrc).not.toContain('agreementsService.sendForSignature(');
    expect(wizardSrc).toContain('agreementsService.sendAgreementForSignature(');
    expect(wizardSrc).toMatch(/if\s*\(\s*actionType\s*===\s*'SEND'\s*&&\s*!finalConfirmed\s*\)/);
    expect(wizardSrc).toContain('disabled={sending || !finalConfirmed}');
    expect(wizardSrc).toContain('checked={finalConfirmed}');
    expect(typeof agreementsService.sendAgreementForSignature).toBe('function');
    expect((agreementsService as any).sendForSignature).toBeUndefined();
  });

  it('Detail destructures update and never calls data.update', () => {
    const detailSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/Detail.jsx'), 'utf8');
    expect(detailSrc).not.toMatch(/\bdata\.update\s*\(/);
    expect(detailSrc).toMatch(/const\s*\{[^}]*\bupdate\b[^}]*\}\s*=\s*useWorkspace\(\)/);
  });

  it('Signing portal hides Download Executed PDF when agreement is only PARTIALLY_SIGNED', async () => {
    vi.spyOn(signingService, 'openSigning').mockResolvedValue({
      participantId: 'p1',
      name: 'Signer One',
      email: 'one@example.com',
      role: 'SIGNER',
      status: 'SIGNED',
      agreementStatus: 'PARTIALLY_SIGNED',
      signingSequence: 1,
      hasSigned: true,
      hasConsented: true,
      finalizingDocument: false,
      document: {
        id: 'ag-1',
        referenceNumber: 'ACM-2026-001',
        title: 'Two-Party NDA',
        clauses: [],
        parties: [],
      },
      consentText: 'I consent.',
    });

    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <Signing token="tok-partial" />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Signature Recorded')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Download Executed PDF/i })).not.toBeInTheDocument();
    expect(screen.getByText(/once all required participants have signed/i)).toBeInTheDocument();
  });

  it('Signing portal shows Check PDF status (not Download) while COMPLETED document is finalizing', async () => {
    vi.spyOn(signingService, 'openSigning').mockResolvedValue({
      participantId: 'p2',
      name: 'Signer Two',
      email: 'two@example.com',
      role: 'SIGNER',
      status: 'SIGNED',
      agreementStatus: 'COMPLETED',
      signingSequence: 2,
      hasSigned: true,
      hasConsented: true,
      finalizingDocument: true,
      document: {
        id: 'ag-1',
        referenceNumber: 'ACM-2026-001',
        title: 'Two-Party NDA',
        clauses: [],
        parties: [],
      },
      consentText: 'I consent.',
    });

    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <Signing token="tok-finalizing" />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Signature Recorded')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Download Executed PDF/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Check PDF status/i })).toBeInTheDocument();
  });

  it('Signing portal shows Download Executed PDF when COMPLETED and PDF is ready', async () => {
    const downloadSpy = vi
      .spyOn(signingService, 'downloadDocument')
      .mockResolvedValue({ downloadUrl: 'https://files.example.com/executed.pdf', expiresIn: 300 });
    vi.spyOn(window, 'open').mockImplementation(() => null);
    vi.spyOn(signingService, 'openSigning').mockResolvedValue({
      participantId: 'p2',
      name: 'Signer Two',
      email: 'two@example.com',
      role: 'SIGNER',
      status: 'SIGNED',
      agreementStatus: 'COMPLETED',
      signingSequence: 2,
      hasSigned: true,
      hasConsented: true,
      finalizingDocument: false,
      document: {
        id: 'ag-1',
        referenceNumber: 'ACM-2026-001',
        title: 'Two-Party NDA',
        clauses: [],
        parties: [],
      },
      consentText: 'I consent.',
    });

    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <Signing token="tok-complete" />
      </QueryClientProvider>,
    );

    const dlBtn = await screen.findByRole('button', { name: /Download Executed PDF/i });
    expect(dlBtn).toBeInTheDocument();
    fireEvent.click(dlBtn);
    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledWith('tok-complete');
    });
  });
});
