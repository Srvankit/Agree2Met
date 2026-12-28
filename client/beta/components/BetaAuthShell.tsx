import type { ReactNode } from 'react';
import { Sun, Moon, ShieldCheck, Lock, FolderLock, ArrowLeft } from 'lucide-react';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Button } from '@/components/ui/button';
import { getNextToggledTheme, resolveTheme, type ThemePreference } from '@/lib/theme';
import { MARKETING_HOME_URL } from '../utils';

export interface BetaAuthShellProps {
  children: ReactNode;
  theme: ThemePreference;
  onSelectTheme: (theme: ThemePreference) => void;
  onHomeClick: () => void;
}

const TRUST_HIGHLIGHTS = [
  {
    icon: Lock,
    title: 'HttpOnly cookie sessions',
    text: 'Authenticated requests are secured with same-origin cookies, CSRF checks, and OAuth PKCE replay protection.',
  },
  {
    icon: FolderLock,
    title: 'Fail-closed malware quarantine',
    text: 'Uploaded files stay blocked in private storage until SHA-256 verification and ClamAV scanning clear them.',
  },
  {
    icon: ShieldCheck,
    title: 'Zero synthetic workspace data',
    text: 'Every account starts genuinely empty and displays only real documents from your private vault.',
  },
] as const;

export function BetaAuthShell({
  children,
  theme,
  onSelectTheme,
  onHomeClick,
}: BetaAuthShellProps) {
  const isDark = resolveTheme(theme) === 'dark';

  return (
    <div className="min-h-dvh bg-background text-foreground grid lg:grid-cols-[1fr_1.05fr]">
      {/* Left: Focused Form Column */}
      <div className="flex min-h-dvh flex-col justify-between bg-surface px-4 py-6 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onHomeClick}
            aria-label="Agree2Met home"
            className="inline-flex items-center rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandLogo variant="horizontal" size="md" decorative />
          </button>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => onSelectTheme(getNextToggledTheme(theme))}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="h-9 w-9 text-muted-foreground hover:text-foreground"
          >
            {isDark ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </header>

        <main className="mx-auto flex w-full max-w-[420px] flex-col py-8 sm:py-10">{children}</main>

        <footer className="flex flex-wrap items-center justify-between gap-3 pt-4 text-xs text-muted-foreground">
          <a
            href={MARKETING_HOME_URL}
            className="inline-flex items-center gap-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Agree2Met overview
          </a>
          <div className="flex items-center gap-3">
            <a
              href={`${MARKETING_HOME_URL}/terms`}
              className="transition-colors hover:text-foreground"
            >
              Terms
            </a>
            <a
              href={`${MARKETING_HOME_URL}/privacy`}
              className="transition-colors hover:text-foreground"
            >
              Privacy
            </a>
          </div>
        </footer>
      </div>

      {/* Right: Editorial Brand Showcase Panel (Desktop only) */}
      <aside
        aria-label="Agree2Met security highlights"
        className="relative hidden flex-col justify-between overflow-hidden border-l border-border bg-subtle/60 px-10 py-8 lg:flex"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--border-strong)_1px,transparent_1px)] [background-size:22px_22px] opacity-35 [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_85%)]"
        />

        <div className="relative space-y-2.5">
          <p className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--primary)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />
            Agree2Met · Public Beta v1.0
          </p>
          <h2 className="max-w-md text-[30px] font-semibold leading-[1.16] tracking-[-0.03em] text-foreground">
            Your private, verified document workspace.
          </h2>
          <p className="max-w-md text-[14px] leading-relaxed text-muted-foreground">
            Store sensitive documents behind encrypted transport, strict tenant isolation, and
            malware quarantine before a single byte can be downloaded.
          </p>
        </div>

        {/* Security Status Preview Card */}
        <div className="relative my-3 space-y-3 rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-md)]">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Public Beta v1.0 pipeline
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-[color-mix(in_oklch,var(--success),transparent_72%)] bg-[var(--success-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--success)]">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Fail-closed
            </span>
          </div>
          <div className="space-y-2 text-[13px]">
            <div className="flex items-center justify-between rounded-md border border-border bg-subtle/50 px-3 py-2">
              <span className="font-medium text-foreground">1. Encrypted upload</span>
              <span className="font-mono text-[11px] text-muted-foreground">Quarantine</span>
            </div>
            <div className="flex items-center justify-between rounded-md border border-border bg-subtle/50 px-3 py-2">
              <span className="font-medium text-foreground">2. SHA-256 &amp; ClamAV scan</span>
              <span className="font-mono text-[11px] text-[var(--primary)]">Verified</span>
            </div>
            <div className="flex items-center justify-between rounded-md border border-border bg-subtle/50 px-3 py-2">
              <span className="font-medium text-foreground">3. Short-lived signed URL</span>
              <span className="font-mono text-[11px] text-[var(--success)]">Clean only</span>
            </div>
          </div>
        </div>

        <div className="relative space-y-2.5">
          {TRUST_HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-[var(--primary)] shadow-[var(--shadow-xs)]">
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[13px] font-semibold text-foreground">{title}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
