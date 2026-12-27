import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MarketingHeader } from '@/components/marketing/MarketingHeader';
import { MarketingFooter } from '@/components/marketing/MarketingFooter';
import { ProductPreview } from '@/components/marketing/ProductPreview';
import { FeatureShowcase } from '@/components/marketing/FeatureShowcase';
import { WorkflowSection } from '@/components/marketing/WorkflowSection';
import { AiWorkspaceSection } from '@/components/marketing/AiWorkspaceSection';
import { SecuritySection } from '@/components/marketing/SecuritySection';
import { SolutionsSection } from '@/components/marketing/SolutionsSection';
import { FAQSection } from '@/components/marketing/FAQSection';
import { FinalCTA } from '@/components/marketing/FinalCTA';
import { useWorkspace } from '@/context/Workspace';
import { authService, type RegistrationMode } from '@/services/authService';
import type { ThemePreference } from '@/lib/theme';

export function Landing() {
  const ws = useWorkspace() as any;
  const user = ws?.user;
  const theme = (ws?.theme || 'system') as ThemePreference;
  const setTheme = (next: ThemePreference) => ws?.setTheme?.(next);

  const [registrationMode, setRegistrationMode] = useState<RegistrationMode>('open');

  useEffect(() => {
    let active = true;
    authService
      .getRegistrationMode()
      .then((mode) => {
        if (active) setRegistrationMode(mode);
      })
      .catch(() => {
        if (active) setRegistrationMode('open');
      });
    return () => {
      active = false;
    };
  }, []);

  const isAuthenticated = Boolean(user);
  const signupLabel =
    registrationMode === 'invite-only' ? 'Have an invitation? Sign up' : 'Create account';

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col">
      <MarketingHeader
        isAuthenticated={isAuthenticated}
        registrationMode={registrationMode}
        theme={theme}
        onSelectTheme={setTheme}
      />

      <main className="flex-1">
        {/* Hero Section */}
        <section
          aria-labelledby="landing-hero-title"
          className="relative overflow-hidden pt-16 pb-20 sm:pt-24 sm:pb-24"
        >
          {/* Subtle architectural dot grid background */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:24px_24px] opacity-55 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]"
          />

          <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center space-y-6 mb-14 sm:mb-16">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/90 px-3 py-1 font-mono text-[11px] font-normal text-muted-foreground shadow-[var(--shadow-xs)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />
                Agree2Met · Beta · Digital agreement workflows
              </div>

              <h1
                id="landing-hero-title"
                className="text-[36px] sm:text-[52px] lg:text-[58px] font-semibold tracking-[-0.035em] leading-[1.06] text-foreground text-balance"
              >
                Clear agreements, from first draft to signature.
              </h1>

              <p className="mx-auto max-w-2xl text-[16px] sm:text-[18px] leading-[1.6] text-muted-foreground text-pretty">
                Draft structured agreements, coordinate multi-party review and consent-first
                signing, and preserve verifiable SHA-256 records in one workspace.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true' ? (
                  <>
                    <Button asChild size="lg">
                      <Link to="/app">
                        Explore Demo
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </Button>
                    <Button asChild size="lg" variant="outline">
                      <a href="#features">Explore product</a>
                    </Button>
                  </>
                ) : isAuthenticated ? (
                  <Button asChild size="lg">
                    <Link to="/app">
                      Go to dashboard
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : (
                  <>
                    {registrationMode !== 'closed' && (
                      <Button asChild size="lg">
                        <Link to="/register">
                          {signupLabel}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </Button>
                    )}
                    <Button
                      asChild
                      size="lg"
                      variant={registrationMode === 'closed' ? 'default' : 'outline'}
                    >
                      <a href="#features">Explore product</a>
                    </Button>
                  </>
                )}
              </div>

              {!isAuthenticated && registrationMode === 'invite-only' && (
                <p
                  className="text-[13px] text-muted-foreground"
                  data-testid="landing-invite-only-note"
                >
                  Registration is by invitation during the beta.
                </p>
              )}
            </div>

            <ProductPreview />
          </div>
        </section>

        <FeatureShowcase />
        <div className="[content-visibility:auto] [contain-intrinsic-size:auto_680px]">
          <WorkflowSection />
        </div>
        <div className="[content-visibility:auto] [contain-intrinsic-size:auto_640px]">
          <AiWorkspaceSection />
        </div>
        <div className="[content-visibility:auto] [contain-intrinsic-size:auto_560px]">
          <SecuritySection />
        </div>
        <div className="[content-visibility:auto] [contain-intrinsic-size:auto_560px]">
          <SolutionsSection />
        </div>
        <div className="[content-visibility:auto] [contain-intrinsic-size:auto_540px]">
          <FAQSection />
        </div>
        <div className="[content-visibility:auto] [contain-intrinsic-size:auto_420px]">
          <FinalCTA isAuthenticated={isAuthenticated} registrationMode={registrationMode} />
        </div>
      </main>

      <MarketingFooter isAuthenticated={isAuthenticated} registrationMode={registrationMode} />
    </div>
  );
}

export function Legal({ kind }: { kind: 'terms' | 'privacy' }) {
  const ws = useWorkspace() as any;
  const user = ws?.user;
  const theme = (ws?.theme || 'system') as ThemePreference;
  const setTheme = (next: ThemePreference) => ws?.setTheme?.(next);

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col">
      <MarketingHeader
        isAuthenticated={Boolean(user)}
        registrationMode="open"
        theme={theme}
        onSelectTheme={setTheme}
      />

      <main className="flex-1 mx-auto w-full max-w-3xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="space-y-6">
          <div className="space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--primary)]">
              Legal · Draft placeholder
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-foreground">
              {kind === 'terms' ? 'Terms of use' : 'Privacy policy'}
            </h1>
          </div>

          <div className="rounded-lg border border-[color-mix(in_oklch,var(--warning),transparent_72%)] bg-[var(--warning-bg)] px-4 py-3 text-[13px] text-[var(--warning)]">
            Draft placeholder — not a final legal policy. Review with qualified counsel before public release.
          </div>

          <div className="space-y-4 text-[15px] leading-[1.75] text-muted-foreground rounded-xl border border-border bg-surface p-6 sm:p-8">
            <p>
              {kind === 'terms'
                ? 'Agree2Met is currently in beta and provides basic electronic signature workflows. Legal validity depends on jurisdiction and document type; consult qualified counsel before relying on any agreement.'
                : 'In real API mode, account sessions use HttpOnly cookies and documents are stored in private buckets behind short-lived signed URLs. In standalone demo mode, sample data is stored locally in your browser. A complete privacy policy reviewed by qualified counsel should replace this placeholder before public launch.'}
            </p>
          </div>
        </div>
      </main>

      <MarketingFooter isAuthenticated={Boolean(user)} registrationMode="open" />
    </div>
  );
}
