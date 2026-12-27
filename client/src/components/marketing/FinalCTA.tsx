import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface FinalCTAProps {
  isAuthenticated: boolean;
  registrationMode: 'open' | 'invite-only' | 'closed';
}

export function FinalCTA({ isAuthenticated, registrationMode }: FinalCTAProps) {
  const signupLabel =
    registrationMode === 'invite-only' ? 'Have an invitation? Sign up' : 'Create account';

  return (
    <section className="border-t border-border py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-2xl border border-border bg-surface px-6 py-14 sm:px-12 sm:py-16 text-center shadow-[var(--shadow-sm)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-56 max-w-xl rounded-full bg-[radial-gradient(ellipse_at_center,color-mix(in_oklch,var(--primary),transparent_86%),transparent_70%)]"
          />
          <div className="relative mx-auto max-w-2xl space-y-5">
            <p className="font-mono text-[11px] font-normal uppercase tracking-[0.1em] text-[var(--primary)]">
              Agree2Met · Beta
            </p>
            <h2 className="text-[28px] sm:text-[38px] font-semibold tracking-[-0.03em] leading-[1.12] text-foreground text-balance">
              Bring every agreement into one calm, verifiable workspace.
            </h2>
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              Draft clearly, collect consent-first signatures, and preserve tamper-evident audit
              records from the very first clause.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true' ? (
                <Button asChild size="lg">
                  <Link to="/app">
                    Explore Demo
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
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
                  <Button asChild size="lg" variant="outline">
                    <Link to="/login">Log in</Link>
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
