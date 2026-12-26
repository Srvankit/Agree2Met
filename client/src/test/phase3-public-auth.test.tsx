import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ProductPreview } from '@/components/marketing/ProductPreview';
import { WorkflowSection } from '@/components/marketing/WorkflowSection';
import { AiWorkspaceSection } from '@/components/marketing/AiWorkspaceSection';
import { FAQSection } from '@/components/marketing/FAQSection';
import { PasswordField } from '@/components/auth/AuthFormField';
import { AcceptInvitation } from '@/pages/AcceptInvitation';
import { StatusPage } from '@/pages/StatusPage';
import { Landing } from '@/pages/Landing';
import { apiClient } from '@/services/api';
import { authService } from '@/services/authService';

const mockNavigate = vi.fn();

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: any) => (
    <a href={typeof to === 'string' ? to : '#'} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => mockNavigate,
}));

vi.mock('@/context/Workspace', () => ({
  useWorkspace: () => ({
    user: null,
    theme: 'light',
    setTheme: vi.fn(),
    toast: vi.fn(),
    refreshSession: vi.fn(),
  }),
}));

describe('UI Phase 3 — Public Website, Auth & Onboarding Interactions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ProductPreview switches interactively between Workspace, Document preview, and Audit chain', () => {
    render(<ProductPreview />);
    expect(screen.getByText('Agreements repository')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Document preview/i }));
    expect(screen.getByText(/1\.0 Scope of Work/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Audit chain/i }));
    expect(screen.getByText('Tamper-evident audit chain')).toBeInTheDocument();
    expect(screen.getByText('AGREEMENT_COMPLETED')).toBeInTheDocument();
  });

  it('WorkflowSection switches through agreement lifecycle stages', () => {
    render(<WorkflowSection />);
    expect(screen.getByText('New draft initialized')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /04.*Sign/i }));
    expect(screen.getByText('Consent-first signing session')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /05.*Manage/i }));
    expect(screen.getByText('Executed record sealed')).toBeInTheDocument();
  });

  it('AiWorkspaceSection switches AI mode previews and shows non-legal-advice disclaimer', () => {
    render(<AiWorkspaceSection />);
    expect(screen.getByText(/does not constitute legal advice/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Review risks/i }));
    expect(screen.getByText(/Agree2Met AI · Review risks/i)).toBeInTheDocument();
  });

  it('FAQSection expands and collapses accordion items cleanly', () => {
    render(<FAQSection />);
    const trigger = screen.getByRole('button', { name: /Is the AI assistant enabled by default/i });
    fireEvent.click(trigger);
    expect(screen.getByText(/disabled by default|optional and only active/i)).toBeInTheDocument();
  });

  it('PasswordField toggles password visibility inline without changing input identity', () => {
    render(<PasswordField id="pw-test" label="Password" defaultValue="Secret@12345" />);
    const input = screen.getByLabelText('Password') as HTMLInputElement;
    expect(input.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input.type).toBe('text');

    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input.type).toBe('password');
  });

  it('AcceptInvitation preserves redirect and invite token across both Sign in and Create account links', async () => {
    window.history.replaceState({}, '', '/accept-invitation?token=inv-abc-999');
    render(<AcceptInvitation />);

    await waitFor(() => {
      const loginLink = screen.getByRole('link', { name: /Sign in to accept/i });
      const regLink = screen.getByRole('link', { name: /Create account/i });
      expect(loginLink.getAttribute('href')).toContain('redirect=%2Faccept-invitation%3Ftoken%3Dinv-abc-999');
      expect(regLink.getAttribute('href')).toContain('redirect=%2Faccept-invitation%3Ftoken%3Dinv-abc-999');
      expect(regLink.getAttribute('href')).toContain('invite=inv-abc-999');
    });
  });

  it('StatusPage removes stale Phase 1 copy and localhost dev leak', async () => {
    vi.spyOn(apiClient, 'getHealth').mockRejectedValue(new Error('Network unavailable'));
    render(<StatusPage />);

    await waitFor(() => {
      expect(screen.getByText(/Unable to reach the status endpoint/i)).toBeInTheDocument();
    });
    expect(document.body.textContent).not.toMatch(/Phase 1 Infrastructure Verification/i);
    expect(document.body.textContent).not.toMatch(/localhost:5000/i);
    expect(document.body.textContent).not.toMatch(/npm run dev:server/i);
  });

  it('Landing omits fabricated certifications, fake legal guarantees, and fake pricing', async () => {
    vi.spyOn(authService, 'getRegistrationMode').mockResolvedValue('open');
    render(<Landing />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        /Clear agreements, from first draft to signature/i,
      );
    });
    expect(document.body.textContent).not.toMatch(
      /SOC\s*2|ISO\s*27001|HIPAA|eIDAS|ESIGN|UETA|\$\d+\/mo/i,
    );
  });
});
