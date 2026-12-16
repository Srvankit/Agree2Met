import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Auth } from '../pages/Auth';
import { authService } from '../services/authService';

const mockNavigate = vi.fn();

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    Link: ({ children, to, ...props }: any) => (
      <a href={typeof to === 'string' ? to : '/auth'} {...props}>
        {children}
      </a>
    ),
    useNavigate: () => mockNavigate,
    useRouterState: ({ select }: any) => select({ location: { searchStr: '', search: {} } }),
  };
});

vi.mock('../context/Workspace', () => ({
  useWorkspace: () => ({
    user: null,
    sessionChecked: true,
    toast: vi.fn(),
    login: vi.fn(),
  }),
}));

describe('Auth /register REGISTRATION_MODE UI states (12B.5)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hides signup form and displays closed notice when REGISTRATION_MODE=closed', async () => {
    vi.spyOn(authService, 'getRegistrationConfig').mockResolvedValue({
      mode: 'closed',
      signupEnabled: false,
      inviteRequired: false,
    });

    render(<Auth mode="register" />);

    await waitFor(() => {
      expect(screen.getByTestId('registration-closed-notice')).toBeInTheDocument();
    });
    expect(screen.getByText(/Self-registration is currently closed/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Create account/i })).not.toBeInTheDocument();
  });

  it('displays invite-only notice and forwards invitation token when REGISTRATION_MODE=invite-only', async () => {
    vi.spyOn(authService, 'getRegistrationConfig').mockResolvedValue({
      mode: 'invite-only',
      signupEnabled: true,
      inviteRequired: true,
    });
    const registerSpy = vi.spyOn(authService, 'register').mockResolvedValue({
      message: 'If this email is not already registered, a verification link has been sent.',
    });

    render(<Auth mode="register" />);

    await waitFor(() => {
      expect(screen.getByTestId('registration-invite-only-notice')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Alice Smith' } });
    fireEvent.change(screen.getByLabelText(/Invitation token/i), {
      target: { value: 'inv-token-123456' },
    });
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'alice@partner.example' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'Strong!Password#2026' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Create account/i }));

    await waitFor(() => {
      expect(registerSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'alice@partner.example',
          inviteToken: 'inv-token-123456',
        }),
      );
    });
  });
});
