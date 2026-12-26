import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { WizardStepper } from '@/components/workflow/WizardStepper';
import { DraftSaveIndicator } from '@/components/workflow/DraftSaveIndicator';
import { AgreementDetailHeader } from '@/components/workflow/AgreementDetailHeader';
import { AgreementOverviewStrip } from '@/components/workflow/AgreementOverviewStrip';
import { DetailTabs } from '@/components/workflow/DetailTabs';
import { queryKeys } from '@/lib/queryKeys';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className }: any) => (
    <a href={typeof to === 'string' ? to : '#'} className={className}>
      {children}
    </a>
  ),
}));

describe('UI Phase 6 — Agreement Wizard & Detail Workspace Components', () => {
  it('scopes detail, attachments, versions, and integrity query keys by userId and orgId', () => {
    expect(queryKeys.agreements.detail('u1', 'org-a', 'ag-1')).not.toEqual(
      queryKeys.agreements.detail('u1', 'org-b', 'ag-1'),
    );
    expect(queryKeys.agreements.attachments('u1', 'org-a', 'ag-1')).not.toEqual(
      queryKeys.agreements.attachments('u2', 'org-a', 'ag-1'),
    );
    expect(queryKeys.agreements.versions('u1', 'org-a', 'ag-1')).not.toEqual(
      queryKeys.agreements.versions('u1', 'org-a', 'ag-2'),
    );
    expect(queryKeys.agreements.integrity('u1', 'org-a', 'ag-1')).not.toEqual(
      queryKeys.agreements.integrity('u2', 'org-a', 'ag-1'),
    );
  });

  it('WizardStepper highlights active step, lets user revisit completed steps, and disables unreached future steps', () => {
    const onSelect = vi.fn();
    render(
      <WizardStepper
        steps={['Details', 'Parties', 'Terms', 'Payment', 'Review', 'Finalization']}
        currentStep={2}
        maxReachedStep={3}
        onSelectStep={onSelect}
      />,
    );

    const activeBtn = screen.getByRole('button', { name: /Terms/i });
    expect(activeBtn).toHaveAttribute('aria-current', 'step');

    const prevBtn = screen.getByRole('button', { name: /Details/i });
    fireEvent.click(prevBtn);
    expect(onSelect).toHaveBeenCalledWith(0);

    const futureBtn = screen.getByRole('button', { name: /Finalization/i });
    expect(futureBtn).toBeDisabled();
  });

  it('DraftSaveIndicator exposes accessible live statuses for saving, saved, conflict, and failed states', () => {
    const { rerender } = render(<DraftSaveIndicator status="Saving…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');

    rerender(<DraftSaveIndicator status="All changes saved" />);
    expect(screen.getByRole('status')).toHaveTextContent('All changes saved');

    rerender(<DraftSaveIndicator status="Conflict detected" />);
    expect(screen.getByRole('status')).toHaveTextContent('Conflict detected');

    rerender(<DraftSaveIndicator status="Failed to save — Retry" />);
    expect(screen.getByRole('status')).toHaveTextContent('Failed to save — Retry');
  });

  it('AgreementDetailHeader renders title, mono reference, category, StatusBadge, and back link', () => {
    render(
      <AgreementDetailHeader
        title="Master Services Agreement"
        referenceNumber="ACM-2026-041"
        category="MSA"
        status="AWAITING_SIGNATURES"
        createdLabel="Dec 20, 2026"
      />,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Master Services Agreement');
    expect(screen.getByText('ACM-2026-041')).toBeInTheDocument();
    expect(screen.getByText('Awaiting Signatures')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /All agreements/i })).toBeInTheDocument();
  });

  it('AgreementOverviewStrip renders value, deadline, and accurate signing progress percentage', () => {
    render(
      <AgreementOverviewStrip
        valueLabel="$24,000"
        deadlineLabel="Dec 31, 2026"
        signedCount={1}
        totalParties={2}
      />,
    );
    expect(screen.getByText('$24,000')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 signed')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Signing progress' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
  });

  it('DetailTabs switches active tab cleanly with accessible role="tab" state', () => {
    const onChange = vi.fn();
    render(
      <DetailTabs
        items={['Overview', 'Document', 'Parties', 'Files']}
        value="Overview"
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Files' }));
    expect(onChange).toHaveBeenCalledWith('Files');
  });

  it('Wizard.jsx and Detail.jsx preserve Phase 1 guards and unsaved-changes protection', () => {
    const wizardSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/Wizard.jsx'), 'utf8');
    expect(wizardSrc).toContain('beforeunload');
    expect(wizardSrc).toContain('DraftSaveIndicator');
    expect(wizardSrc).toContain('WizardStepper');
    expect(wizardSrc).toContain('sendAgreementForSignature(');
    expect(wizardSrc).toMatch(/if\s*\(\s*actionType\s*===\s*'SEND'\s*&&\s*!finalConfirmed\s*\)/);

    const detailSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/Detail.jsx'), 'utf8');
    expect(detailSrc).toContain('AgreementDetailHeader');
    expect(detailSrc).toContain('AgreementOverviewStrip');
    expect(detailSrc).toContain('DetailTabs');
    expect(detailSrc).not.toMatch(/\bdata\.update\s*\(/);
  });
});
