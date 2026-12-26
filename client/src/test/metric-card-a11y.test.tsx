import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { FileText } from 'lucide-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { MetricCard } from '@/components/dashboard/MetricCard';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

describe('MetricCard accessibility structure', () => {
  it('never nests the info tooltip button inside an anchor link', () => {
    const { container } = render(
      <TooltipProvider>
        <MetricCard
          label="Total agreements"
          value={62}
          icon={FileText}
          definition="All non-archived agreements in this organization."
          href="/app/agreements"
        />
      </TooltipProvider>
    );

    const tooltipBtn = screen.getByRole('button', { name: 'Definition of Total agreements' });
    expect(tooltipBtn.closest('a')).toBeNull();
    expect(container.querySelectorAll('a button').length).toBe(0);
    expect(screen.getAllByRole('link').length).toBeGreaterThanOrEqual(1);
    expect(tooltipBtn.className).toContain('h-6');
    expect(tooltipBtn.className).toContain('w-6');
  });
});
