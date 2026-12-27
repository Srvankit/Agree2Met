import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Sun, Moon, ShieldCheck, Lock, Link2, ArrowLeft } from 'lucide-react';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Button } from '@/components/ui/button';
import { useWorkspace } from '@/context/Workspace';
import { getNextToggledTheme, resolveTheme, type ThemePreference } from '@/lib/theme';

export interface AuthLayoutProps {
  children: ReactNode;
  backTo?: string;
  backLabel?: string;
}

const TRUST_HIGHLIGHTS = [
  {
    icon: Lock,
    title: 'HttpOnly cookie sessions',
    text: 'Authenticated requests are protected with CSRF double-submit verification.',
  },
  {
    icon: Link2,
    title: 'SHA-256 audit chain',
    text: 'Every lifecycle, consent, and signature action links sequentially to prior events.',
  },
  {
    icon: ShieldCheck,
    title: 'Private document storage',
    text: 'Agreement PDFs and exhibits are delivered only via short-lived signed URLs.',
  },
] as const;

export function AuthLayout({
  children,
  backTo = '/',
  backLabel = 'About Agree2Met',
}: AuthLayoutProps) {
  const ws = useWorkspace() as any;
  const theme = (ws?.theme || 'system') as ThemePreference;
  const setTheme = (next: ThemePreference) => ws?.setTheme?.(next);
  const effectiveTheme = resolveTheme(theme);
  const isDark = effectiveTheme === 'dark';

  return (
    <div className="min-h-dvh bg-background text-foreground grid lg:grid-cols-[1fr_1.05fr]">
      {/* Left: Focused Form Column */}
      <div className="flex min-h-dvh flex-col justify-between px-4 py-6 sm:px-8 lg:px-12 bg-surface">
        <header className="flex items-center justify-between gap-3">
          <Link
            to="/"
            aria-label="Agree2Met home"
            className="inline-flex items-center rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandLogo variant="horizontal" size="md" decorative />
          </Link>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setTheme(getNextToggledTheme(theme))}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
            >
              {isDark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[400px] flex-col py-10">{children}</main>

        <footer className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground pt-4">
          <Link
            to={backTo}
            className="inline-flex items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {backLabel} →
          </Link>
          <div className="flex items-center gap-3">
            <Link to="/terms" className="hover:text-foreground transition-colors">
              Terms
            </Link>
            <Link to="/privacy" className="hover:text-foreground transition-colors">
              Privacy
            </Link>
          </div>
        </footer>
      </div>

      {/* Right: Editorial Brand Showcase Panel (Desktop only) */}
      <aside
        aria-label="Agree2Met security highlights"
        className="hidden lg:flex relative flex-col justify-between overflow-hidden border-l border-border bg-subtle/60 p-12"
      >
        {/* Subtle architectural dot pattern */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--border-strong)_1px,transparent_1px)] [background-size:22px_22px] opacity-35 [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_85%)]"
        />

        <div className="relative space-y-2">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--primary)]">
            Agree2Met · Beta
          </p>
          <h2 className="max-w-md text-[30px] font-semibold tracking-[-0.03em] leading-[1.16] text-foreground">
            One calm, verifiable home for every agreement.
          </h2>
          <p className="max-w-md text-[14px] leading-relaxed text-muted-foreground">
            Draft structured clauses, coordinate multi-party review and consent-first signing, and
            keep every audit record intact.
          </p>
        </div>

        {/* Mini Agreement Paper Card */}
        <div className="relative my-8 rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-md)] space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Illustrative record preview
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-[color-mix(in_oklch,var(--success),transparent_75%)] bg-[var(--success-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--success)]">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Verified
            </span>
          </div>
          <div style={{ fontFamily: 'var(--font-document)' }} className="space-y-1.5">
            <p className="text-lg font-semibold text-foreground">Master Services Agreement</p>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Electronic consent recorded for all designated signers. Version snapshot frozen prior
              to dispatch with sequential hash verification.
            </p>
          </div>
          <div className="rounded-md border border-border bg-subtle/60 px-3 py-2 font-mono text-[11px] text-muted-foreground">
            SHA-256 · 9f84b2c7d410…e31a60d8
          </div>
        </div>

        {/* Verified Security Pillars */}
        <div className="relative space-y-4">
          {TRUST_HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-[var(--primary)] shadow-[var(--shadow-xs)]">
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[13px] font-semibold text-foreground">{title}</p>
                <p className="text-xs text-muted-foreground leading-relaxed">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
