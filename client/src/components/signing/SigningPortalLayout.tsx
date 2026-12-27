import { useState, useEffect, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { LockKeyhole, Moon, Sun } from 'lucide-react';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Button } from '@/components/ui/button';
import {
  applyThemeToDocument,
  getNextToggledTheme,
  persistThemePreference,
  readStoredThemePreference,
  type ThemePreference,
} from '@/lib/theme';

export interface SigningPortalLayoutProps {
  children: ReactNode;
  sessionLabel?: string;
  agreementRef?: string;
}

/**
 * Dedicated, focused layout for external signing invitations (/sign, /sign/$token).
 * Intentionally excludes the authenticated AppShell, workspace sidebar, org switcher,
 * command palette, notifications, and any internal /app/* navigation links.
 */
export function SigningPortalLayout({
  children,
  sessionLabel = 'Signing Session',
  agreementRef,
}: SigningPortalLayoutProps) {
  const [mounted, setMounted] = useState(false);
  const [themePref, setThemePref] = useState<ThemePreference>('light');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    setMounted(true);
    const stored = readStoredThemePreference();
    setThemePref(stored);
    setResolvedTheme(applyThemeToDocument(stored));
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const resolved = applyThemeToDocument(themePref);
    setResolvedTheme(resolved);
    if (themePref !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setResolvedTheme(applyThemeToDocument('system'));
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [mounted, themePref]);

  const toggleTheme = () => {
    const next = getNextToggledTheme(themePref);
    persistThemePreference(next);
    setMounted(true);
    setThemePref(next);
    setResolvedTheme(applyThemeToDocument(next));
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg)] text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-[960px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            aria-label="Agree2Met home"
          >
            <BrandLogo variant="horizontal" size="sm" decorative />
          </Link>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {agreementRef && (
              <span className="hidden rounded-md border border-border bg-subtle px-2 py-1 font-mono text-[11px] font-medium text-muted-foreground sm:inline-block">
                {agreementRef}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-subtle px-2.5 py-1 text-[11px] font-medium text-muted-foreground whitespace-nowrap">
              <LockKeyhole className="h-3.5 w-3.5 text-[var(--primary)]" aria-hidden="true" />
              <span>{sessionLabel}</span>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={toggleTheme}
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[960px] flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>

      <footer className="border-t border-border bg-surface/60">
        <div className="mx-auto flex w-full max-w-[960px] flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <span>
            Electronic signing invitation powered by <strong className="font-medium text-foreground">Agree2Met</strong>
          </span>
          <div className="flex items-center gap-4">
            <Link to="/privacy" className="hover:text-foreground transition-colors">
              Privacy
            </Link>
            <Link to="/terms" className="hover:text-foreground transition-colors">
              Terms
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
