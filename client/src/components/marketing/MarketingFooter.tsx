import { Link } from '@tanstack/react-router';
import { BrandLogo } from '@/components/brand/BrandLogo';

export interface MarketingFooterProps {
  isAuthenticated: boolean;
  registrationMode: 'open' | 'invite-only' | 'closed';
}

export function MarketingFooter({ isAuthenticated, registrationMode }: MarketingFooterProps) {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-5">
          {/* Brand column */}
          <div className="lg:col-span-2 space-y-4">
            <Link to="/" aria-label="Agree2Met home" className="inline-flex items-center rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
              <BrandLogo variant="horizontal" size="md" decorative />
            </Link>
            <p className="max-w-sm text-[13px] leading-relaxed text-muted-foreground">
              Agree2Met · Beta — structured digital agreement workflows with consent-first signing,
              version history, private document storage, and SHA-256 tamper-evident audit trails.
            </p>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              Basic electronic signature workflows only. Legal validity depends on jurisdiction and
              document type; consult qualified counsel for formal legal advice.
            </p>
          </div>

          {/* Product */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-foreground">
              Product
            </h3>
            <ul className="space-y-2 text-[13px] text-muted-foreground list-none m-0 p-0">
              <li>
                <a href="/#features" className="hover:text-foreground transition-colors">
                  Features
                </a>
              </li>
              <li>
                <a href="/#how-it-works" className="hover:text-foreground transition-colors">
                  Agreement lifecycle
                </a>
              </li>
              <li>
                <a href="/#ai-workspace" className="hover:text-foreground transition-colors">
                  AI assistant (Optional)
                </a>
              </li>
              <li>
                <a href="/#security" className="hover:text-foreground transition-colors">
                  Security &amp; integrity
                </a>
              </li>
              <li>
                <a href="/#faq" className="hover:text-foreground transition-colors">
                  FAQ
                </a>
              </li>
            </ul>
          </div>

          {/* Solutions */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-foreground">
              Solutions
            </h3>
            <ul className="space-y-2 text-[13px] text-muted-foreground list-none m-0 p-0">
              <li>
                <a href="/#solutions" className="hover:text-foreground transition-colors">
                  Freelancers
                </a>
              </li>
              <li>
                <a href="/#solutions" className="hover:text-foreground transition-colors">
                  Startups
                </a>
              </li>
              <li>
                <a href="/#solutions" className="hover:text-foreground transition-colors">
                  Small &amp; medium teams
                </a>
              </li>
              <li>
                <a href="/#solutions" className="hover:text-foreground transition-colors">
                  Recurring agreements
                </a>
              </li>
            </ul>
          </div>

          {/* Access & Legal */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-foreground">
              Resources
            </h3>
            <ul className="space-y-2 text-[13px] text-muted-foreground list-none m-0 p-0">
              <li>
                <Link to="/status" className="hover:text-foreground transition-colors">
                  System status
                </Link>
              </li>
              <li>
                <Link to="/terms" className="hover:text-foreground transition-colors">
                  Terms (Placeholder)
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="hover:text-foreground transition-colors">
                  Privacy (Placeholder)
                </Link>
              </li>
              {import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true' ? (
                <li>
                  <Link to="/app" className="font-medium text-primary hover:underline">
                    Explore Demo
                  </Link>
                </li>
              ) : isAuthenticated ? (
                <li>
                  <Link to="/app" className="font-medium text-primary hover:underline">
                    Go to dashboard
                  </Link>
                </li>
              ) : (
                <>
                  <li>
                    <Link to="/login" className="hover:text-foreground transition-colors">
                      Log in
                    </Link>
                  </li>
                  {registrationMode !== 'closed' && (
                    <li>
                      <Link to="/register" className="hover:text-foreground transition-colors">
                        {registrationMode === 'invite-only' ? 'Have an invitation? Sign up' : 'Create account'}
                      </Link>
                    </li>
                  )}
                </>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between text-xs text-muted-foreground">
          <p>© {year} Agree2Met. All rights reserved.</p>
          <p className="font-mono text-[11px]">Agree2Met · Beta</p>
        </div>
      </div>
    </footer>
  );
}
