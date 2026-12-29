import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GatewayApp } from '../../gateway/GatewayApp';

describe('Netlify Marketing Gateway', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/');
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('replaces default Explore Demo with Get started and Sign in links to Render without cross-domain fetches', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<GatewayApp />);

    expect(screen.queryByTestId('public-demo-banner')).not.toBeInTheDocument();
    expect(screen.queryByText(/explore demo/i)).not.toBeInTheDocument();

    const getStartedLinks = screen.getAllByRole('link', { name: /get started|create free account/i });
    expect(getStartedLinks.length).toBeGreaterThanOrEqual(3);
    for (const link of getStartedLinks) {
      expect(link).toHaveAttribute('href', 'https://agree2met.onrender.com/register');
    }

    const signInLinks = screen.getAllByRole('link', { name: /sign in/i });
    expect(signInLinks.length).toBeGreaterThanOrEqual(3);
    for (const link of signInLinks) {
      expect(link).toHaveAttribute('href', 'https://agree2met.onrender.com/login');
    }

    expect(screen.getByRole('heading', { name: /available now in public beta v2\.0/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^current beta limitations$/i })).toBeInTheDocument();
    expect(screen.queryByText(/public beta v1\.0/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/planned for upcoming releases/i)).not.toBeInTheDocument();
    expect(screen.getByText(/multi-party review & consent-first electronic signing/i)).toBeInTheDocument();
    expect(screen.getByText(/personal document vault preserved from v1\.0/i)).toBeInTheDocument();
    expect(screen.getByText(/winansi character set/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Theme toggle works cleanly
    fireEvent.click(screen.getByRole('button', { name: /switch to (dark|light) theme/i }));
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('redirects /login and /register to Render via handoff cards with zero password inputs', () => {
    window.history.replaceState({}, '', '/login');
    const { container, unmount } = render(<GatewayApp />);
    expect(container.querySelector('input[type="password"]')).toBeNull();
    expect(screen.getByRole('link', { name: /continue to sign in/i })).toHaveAttribute(
      'href',
      'https://agree2met.onrender.com/login',
    );
    unmount();

    window.history.replaceState({}, '', '/register');
    const { container: regContainer } = render(<GatewayApp />);
    expect(regContainer.querySelector('input[type="password"]')).toBeNull();
    expect(screen.getByRole('link', { name: /continue to registration/i })).toHaveAttribute(
      'href',
      'https://agree2met.onrender.com/register',
    );
  });
});
