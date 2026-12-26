import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  validateWizardStep,
  calculateDraftTotal,
  hasUnsavedDraftContent,
} from '@/components/workflow/wizardHelpers';
import { mapDetailErrorCopy } from '@/components/workflow/DetailErrorState';
import { WizardConflictModal } from '@/components/workflow/WizardConflictModal';
import { StatusDistributionChart } from '@/components/dashboard/StatusDistributionChart';

describe('UI Phase 9 — Extracted Helpers, Conflict Modal, Error Mapping & SEO Guards', () => {
  it('validateWizardStep enforces required rules for Steps 0–3', () => {
    const base = {
      title: '',
      category: 'Service Agreement',
      deadline: '',
      parties: [{ name: 'Alex', email: 'alex@agree2met.com' }],
      clauses: [],
      milestones: [{ title: 'Kickoff', amount: -10 }],
    };

    expect(validateWizardStep(base, 0)).toMatch(/name and deadline/i);
    expect(validateWizardStep({ ...base, title: 'MSA', deadline: '2027-01-01' }, 0)).toBe('');

    expect(validateWizardStep(base, 1)).toMatch(/two parties/i);
    expect(
      validateWizardStep(
        {
          ...base,
          parties: [
            { name: 'Alex', email: 'alex@agree2met.com' },
            { name: 'Jordan', email: 'jordan@northwind.example' },
          ],
        },
        1,
      ),
    ).toBe('');

    expect(validateWizardStep(base, 2)).toMatch(/heading and text/i);
    expect(
      validateWizardStep(
        { ...base, clauses: [{ title: 'Scope', text: 'Deliver work.' }] },
        2,
      ),
    ).toBe('');

    expect(validateWizardStep(base, 3)).toMatch(/non-negative/i);
    expect(
      validateWizardStep(
        { ...base, milestones: [{ title: 'Kickoff', amount: 2500 }] },
        3,
      ),
    ).toBe('');
  });

  it('calculateDraftTotal and hasUnsavedDraftContent handle edge cases cleanly', () => {
    expect(calculateDraftTotal([{ title: 'A', amount: 1200 }, { title: 'B', amount: '350.5' }])).toBeCloseTo(1550.5);
    expect(hasUnsavedDraftContent(null)).toBe(false);
    expect(hasUnsavedDraftContent('{broken-json')).toBe(false);
    expect(hasUnsavedDraftContent(JSON.stringify({ title: '', description: '', parties: [{ name: 'A' }, { name: '' }] }))).toBe(false);
    expect(hasUnsavedDraftContent(JSON.stringify({ title: 'Draft MSA', parties: [] }))).toBe(true);
    expect(hasUnsavedDraftContent(JSON.stringify({ title: '', parties: [{ name: 'A' }, { email: 'b@c.com' }] }))).toBe(true);
  });

  it('mapDetailErrorCopy returns accurate, non-leaking titles for HTTP statuses', () => {
    expect(mapDetailErrorCopy({ statusCode: 404 }).title).toBe('Agreement not found');
    expect(mapDetailErrorCopy({ statusCode: 403 }).title).toBe('Access restricted');
    expect(mapDetailErrorCopy({ statusCode: 500 }).title).toBe('Temporary server error');
    expect(mapDetailErrorCopy({ statusCode: 503 }).title).toBe('Temporary server error');
    expect(mapDetailErrorCopy({ statusCode: 0, message: 'Offline' }).title).toBe('Connection error');
    expect(mapDetailErrorCopy(null).title).toBe('Agreement not found');
  });

  it('WizardConflictModal exposes all 3 resolution paths safely', () => {
    const onStepChange = vi.fn();
    const onPrepareOverwrite = vi.fn();
    const onKeepAsNewDraft = vi.fn();

    render(
      <WizardConflictModal
        open={true}
        step="CHOICE"
        serverAgreement={{ title: 'Server Title', rowVersion: 2, clauses: [{}] }}
        createdCopy={null}
        onClose={vi.fn()}
        onStepChange={onStepChange}
        onPrepareOverwrite={onPrepareOverwrite}
        onKeepAsNewDraft={onKeepAsNewDraft}
        onReloadLatest={vi.fn()}
        onForceOverwrite={vi.fn()}
        onOpenCopy={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Reload latest/i }));
    expect(onStepChange).toHaveBeenCalledWith('CONFIRM_RELOAD');

    fireEvent.click(screen.getByRole('button', { name: /Overwrite server version/i }));
    expect(onPrepareOverwrite).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Keep my version as new draft/i }));
    expect(onKeepAsNewDraft).toHaveBeenCalledTimes(1);
  });

  it('private routes declare noindex, nofollow robots metadata', () => {
    for (const rel of [
      'src/routes/app.tsx',
      'src/routes/sign.$token.tsx',
      'src/routes/sign.index.tsx',
      'src/routes/_authenticated/account.tsx',
    ]) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(src, rel).toContain('noindex, nofollow');
    }
  });

  it('Supporting.jsx delegates legacy routes cleanly without unreachable chart imports', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/Supporting.jsx'), 'utf8');
    expect(src).not.toContain('ActivityChart');
    expect(src).not.toContain('CategoryBars');
    expect(src).not.toContain('StatusDonut');
    expect(src).toContain('return <Deadlines />');
    expect(src).toContain('return <Notifications />');
    expect(src).toContain('return <Team />');
  });

  it('StatusDistributionChart renders ErrorState (not fake empty) on malformed non-array response', () => {
    render(<StatusDistributionChart data={{ DRAFT: 2 } as any} />);
    expect(screen.getByText('Unable to load status breakdown')).toBeInTheDocument();
    expect(screen.queryByText('No agreements yet')).not.toBeInTheDocument();
  });
});
