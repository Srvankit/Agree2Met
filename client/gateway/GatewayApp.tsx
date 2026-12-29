import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  Menu,
  Moon,
  Repeat,
  Rocket,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { ProductPreview } from '@/components/marketing/ProductPreview';
import { FeatureShowcase } from '@/components/marketing/FeatureShowcase';
import { WorkflowSection } from '@/components/marketing/WorkflowSection';
import { AiWorkspaceSection } from '@/components/marketing/AiWorkspaceSection';
import { SecuritySection } from '@/components/marketing/SecuritySection';
import { SolutionsSection } from '@/components/marketing/SolutionsSection';
import { FAQSection } from '@/components/marketing/FAQSection';
import { SectionHeading } from '@/components/marketing/SectionHeading';
import {
  applyThemeToDocument,
  getNextToggledTheme,
  persistThemePreference,
  readStoredThemePreference,
  resolveTheme,
  type ThemePreference,
} from '@/lib/theme';
import { cn } from '@/lib/utils';

const APP_BASE_URL = (
  import.meta.env['VITE_PUBLIC_BETA_URL'] || 'https://agree2met.onrender.com'
).replace(/\/+$/, '');

export const SIGN_IN_URL = `${APP_BASE_URL}/login`;
export const GET_STARTED_URL = `${APP_BASE_URL}/register`;

type GatewayPage = 'home' | 'terms' | 'privacy' | 'auth-signin' | 'auth-register' | 'not-found';

function resolvePage(pathname: string): GatewayPage {
  if (pathname === '/' || pathname === '') return 'home';
  if (pathname === '/terms') return 'terms';
  if (pathname === '/privacy') return 'privacy';
  if (pathname === '/login') return 'auth-signin';
  if (pathname === '/register') return 'auth-register';
  return 'not-found';
}

const PRIMARY_LINKS = [
  { label: 'Beta status', hash: '#availability' },
  { label: 'Features', hash: '#features' },
  { label: 'How it works', hash: '#how-it-works' },
  { label: 'Security', hash: '#security' },
  { label: 'FAQ', hash: '#faq' },
] as const;

const SOLUTIONS_ITEMS = [
  {
    label: 'Freelancers & consultants',
    desc: 'Client proposals, SOWs & NDAs',
    href: '#solutions',
    icon: Briefcase,
  },
  {
    label: 'Startups & founders',
    desc: 'Fast multi-party sign-off',
    href: '#solutions',
    icon: Rocket,
  },
  {
    label: 'Growing teams & SMBs',
    desc: 'Role-scoped workspace controls',
    href: '#solutions',
    icon: Building2,
  },
  {
    label: 'Recurring agreements',
    desc: 'Deadlines, reminders & renewals',
    href: '#solutions',
    icon: Repeat,
  },
] as const;

const LIVE_IN_BETA = [
  'Real email & password authentication with verification, password reset & session revocation',
  'Google OAuth 2.0 sign-in & authenticated account linking',
  'Agreement creation, drafting wizard & full lifecycle management',
  'Agreement version history, diffs & SHA-256 tamper-evident audit trails',
  'Multi-party review & consent-first electronic signing',
  'Draft & executed PDF generation with completion certificates',
  'Personal document vault preserved from v1.0 with SHA-256 checksums',
  'Agreement attachments behind private storage & short-lived signed URLs',
  'Categories & reusable starter clauses library',
  'Team management, organization invitations & role-based permissions',
  'Workspace dashboard & live agreement analytics',
  'Deadlines calendar, reminders & in-app notifications',
] as const;

const BETA_LIMITATIONS = [
  'AI Assistant is disabled by default until configured by the server operator and explicitly enabled by an organization admin.',
  'Uploaded vault files and agreement attachments remain quarantined (non-downloadable) until malware scanning completes.',
  'Background reminder dispatch, email retries, and recovery sweeps depend on scheduled or manual processing rather than 24/7 workers.',
  'PDF generation currently supports the WinAnsi character set (including €, £, ¥, em-dashes, smart quotes & Latin-1); unsupported glyphs are rejected rather than silently altered.',
  'Public beta enrollment is limited and may be paused temporarily during live checks or capacity limits.',
  'The templates library provides categories and reusable starter clauses only — no separate full-document template store.',
] as const;

function BetaAvailabilitySection() {
  return (
    <section
      id="availability"
      aria-labelledby="availability-heading"
      className="border-t border-border bg-subtle/35 py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-10">
        <SectionHeading
          id="availability-heading"
          eyebrow="Public Beta v2.0"
          title="What’s live today — and current beta limitations."
          description="Your real Agree2Met workspace runs on our dedicated application service with zero synthetic data and transparent operational disclosures."
        />

        <div className="grid gap-5 md:grid-cols-2">
          <article className="rounded-xl border border-[color-mix(in_oklch,var(--success),transparent_70%)] bg-surface p-6 shadow-[var(--shadow-xs)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[16px] font-semibold text-foreground">
                Available now in Public Beta v2.0
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_oklch,var(--success),transparent_72%)] bg-[var(--success-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--success)]">
                Live
              </span>
            </div>
            <ul className="m-0 list-none space-y-2.5 p-0 text-[13px] text-foreground">
              {LIVE_IN_BETA.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </article>

          <article className="rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-xs)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[16px] font-semibold text-foreground">
                Current beta limitations
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-subtle px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                Disclosed
              </span>
            </div>
            <ul className="m-0 list-none space-y-2.5 p-0 text-[13px] text-muted-foreground">
              {BETA_LIMITATIONS.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Clock3 className="mt-0.5 h-4 w-4 shrink-0 opacity-75" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </article>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          Free during Public Beta v2.0. No payment card required. Enrollment is capped and may be
          paused briefly during live testing or capacity checks.
        </p>
      </div>
    </section>
  );
}

export function GatewayApp() {
  const [page, setPage] = useState<GatewayPage>(() => resolvePage(window.location.pathname));
  const [theme, setTheme] = useState<ThemePreference>(() => readStoredThemePreference());
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    applyThemeToDocument(theme);
    persistThemePreference(theme);
    if (theme !== 'system' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeToDocument('system');
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [theme]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onPop = () => setPage(resolvePage(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigateLocal = (path: string, next: GatewayPage) => {
    window.history.pushState({}, '', path);
    setPage(next);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const isDark = resolveTheme(theme) === 'dark';

  const header = (
    <header
      className={cn(
        'sticky top-0 z-[var(--z-header)] w-full transition-[background-color,border-color,box-shadow] duration-200',
        scrolled
          ? 'border-b border-border bg-surface/90 backdrop-blur-md shadow-[var(--shadow-xs)]'
          : 'border-b border-transparent bg-background',
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            navigateLocal('/', 'home');
          }}
          className="inline-flex shrink-0 items-center rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Agree2Met home"
        >
          <BrandLogo variant="horizontal" size="md" decorative />
        </a>

        {/* Desktop Nav */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
          {PRIMARY_LINKS.map((link) => (
            <a
              key={link.hash}
              href={page === 'home' ? link.hash : `/${link.hash}`}
              className="rounded-md px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-subtle hover:text-foreground"
            >
              {link.label}
            </a>
          ))}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-subtle hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                Solutions
                <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" sideOffset={8} className="w-72 p-1.5">
              {SOLUTIONS_ITEMS.map(({ label, desc, href, icon: Icon }) => (
                <DropdownMenuItem key={label} asChild className="cursor-pointer p-2.5">
                  <a href={page === 'home' ? href : `/${href}`} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-subtle text-[var(--primary)]">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium text-foreground">{label}</span>
                      <span className="block text-xs text-muted-foreground">{desc}</span>
                    </span>
                  </a>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-subtle hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                Resources
                <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" sideOffset={8} className="w-56 p-1.5">
              <DropdownMenuItem asChild className="cursor-pointer p-2">
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateLocal('/privacy', 'privacy');
                  }}
                  className="flex items-center gap-2.5"
                >
                  <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>Privacy policy</span>
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="cursor-pointer p-2">
                <a
                  href="/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateLocal('/terms', 'terms');
                  }}
                  className="flex items-center gap-2.5"
                >
                  <FileText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>Terms of use</span>
                </a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        {/* Right Controls */}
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

          <div className="hidden items-center gap-2 sm:flex">
            <Button asChild variant="ghost" size="sm">
              <a href={SIGN_IN_URL}>Sign in</a>
            </Button>
            <Button asChild size="sm">
              <a href={GET_STARTED_URL}>
                Get started
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </Button>
          </div>

          {/* Mobile Menu Drawer */}
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label="Open navigation menu"
                className="h-9 w-9 bg-surface lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent
              side="right"
              className="flex w-[300px] flex-col border-l border-border bg-surface p-0"
            >
              <SheetHeader className="border-b border-border px-5 py-4 text-left">
                <SheetTitle>
                  <BrandLogo variant="horizontal" size="sm" alt="Agree2Met" />
                </SheetTitle>
              </SheetHeader>
              <nav
                aria-label="Mobile navigation"
                className="flex-1 space-y-5 overflow-y-auto px-4 py-4"
              >
                <div className="space-y-1">
                  <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
                    Product
                  </p>
                  {PRIMARY_LINKS.map((link) => (
                    <a
                      key={link.hash}
                      href={page === 'home' ? link.hash : `/${link.hash}`}
                      onClick={() => setMobileOpen(false)}
                      className="block rounded-md px-2.5 py-2 text-sm font-medium text-foreground hover:bg-subtle"
                    >
                      {link.label}
                    </a>
                  ))}
                  <a
                    href={page === 'home' ? '#solutions' : '/#solutions'}
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-md px-2.5 py-2 text-sm font-medium text-foreground hover:bg-subtle"
                  >
                    Solutions
                  </a>
                </div>

                <div className="space-y-1">
                  <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
                    Resources
                  </p>
                  <a
                    href="/privacy"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateLocal('/privacy', 'privacy');
                    }}
                    className="block rounded-md px-2.5 py-2 text-sm text-muted-foreground hover:bg-subtle hover:text-foreground"
                  >
                    Privacy policy
                  </a>
                  <a
                    href="/terms"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateLocal('/terms', 'terms');
                    }}
                    className="block rounded-md px-2.5 py-2 text-sm text-muted-foreground hover:bg-subtle hover:text-foreground"
                  >
                    Terms of use
                  </a>
                </div>
              </nav>

              <div className="space-y-2 border-t border-border p-4">
                <Button asChild className="w-full">
                  <a href={GET_STARTED_URL}>
                    Get started
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </a>
                </Button>
                <Button asChild variant="outline" className="w-full bg-surface">
                  <a href={SIGN_IN_URL}>Sign in</a>
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );

  const footer = (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-2">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigateLocal('/', 'home');
              }}
              aria-label="Agree2Met home"
              className="inline-flex items-center rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <BrandLogo variant="horizontal" size="md" decorative />
            </a>
            <p className="max-w-sm text-[13px] leading-relaxed text-muted-foreground">
              Agree2Met · Public Beta v2.0 — structured agreement drafting, version history,
              multi-party signing, PDF completion certificates, and private verified document
              storage.
            </p>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              Agree2Met does not provide legal advice. Consult qualified counsel for legal validity
              requirements in your jurisdiction.
            </p>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-foreground">
              Product
            </h3>
            <ul className="m-0 list-none space-y-2 p-0 text-[13px] text-muted-foreground">
              <li>
                <a href="/#availability" className="transition-colors hover:text-foreground">
                  Public Beta v2.0 scope
                </a>
              </li>
              <li>
                <a href="/#features" className="transition-colors hover:text-foreground">
                  Features
                </a>
              </li>
              <li>
                <a href="/#how-it-works" className="transition-colors hover:text-foreground">
                  Agreement lifecycle
                </a>
              </li>
              <li>
                <a href="/#security" className="transition-colors hover:text-foreground">
                  Security &amp; integrity
                </a>
              </li>
              <li>
                <a href="/#faq" className="transition-colors hover:text-foreground">
                  FAQ
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-foreground">
              Account
            </h3>
            <ul className="m-0 list-none space-y-2 p-0 text-[13px] text-muted-foreground">
              <li>
                <a href={GET_STARTED_URL} className="font-medium text-primary hover:underline">
                  Get started
                </a>
              </li>
              <li>
                <a href={SIGN_IN_URL} className="transition-colors hover:text-foreground">
                  Sign in
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-foreground">
              Legal
            </h3>
            <ul className="m-0 list-none space-y-2 p-0 text-[13px] text-muted-foreground">
              <li>
                <a
                  href="/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateLocal('/terms', 'terms');
                  }}
                  className="transition-colors hover:text-foreground"
                >
                  Terms (Draft)
                </a>
              </li>
              <li>
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateLocal('/privacy', 'privacy');
                  }}
                  className="transition-colors hover:text-foreground"
                >
                  Privacy (Draft)
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Agree2Met. All rights reserved.</p>
          <p className="font-mono text-[11px]">Agree2Met · Public Beta v2.0</p>
        </div>
      </div>
    </footer>
  );

  if (page === 'terms' || page === 'privacy') {
    return (
      <div className="flex min-h-dvh flex-col bg-background text-foreground">
        {header}
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-14 sm:px-6 sm:py-20">
          <div className="space-y-6">
            <div className="space-y-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--primary)]">
                Legal · Draft placeholder
              </p>
              <h1 className="text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl">
                {page === 'terms' ? 'Terms of use' : 'Privacy policy'}
              </h1>
            </div>
            <div className="rounded-lg border border-[color-mix(in_oklch,var(--warning),transparent_72%)] bg-[var(--warning-bg)] px-4 py-3 text-[13px] text-[var(--warning)]">
              Draft placeholder — review with qualified legal counsel before broad public release.
            </div>
            <div className="space-y-4 rounded-xl border border-border bg-surface p-6 text-[15px] leading-[1.75] text-muted-foreground sm:p-8">
              <p>
                {page === 'terms'
                  ? 'Agree2Met is offered as Public Beta v2.0 with real accounts, agreement lifecycle workflows, basic multi-party electronic signing, PDF completion certificates, and private document storage. Enrollment is limited and features operate with disclosed beta constraints (including fail-closed malware quarantine and WinAnsi PDF character support). Legal validity depends on jurisdiction and document type — consult qualified counsel.'
                  : 'Real Public Beta v2.0 accounts authenticate directly on our application domain using HttpOnly session cookies, CSRF protection, and Google OAuth 2.0/OIDC. Agreement PDFs, attachments, and personal vault documents are stored privately behind SHA-256 verification and fail-closed malware quarantine. AI Assistant processing is disabled unless explicitly configured and enabled. This marketing site collects no passwords and stores no user documents.'}
              </p>
            </div>
          </div>
        </main>
        {footer}
      </div>
    );
  }

  if (page === 'auth-signin' || page === 'auth-register') {
    const isRegister = page === 'auth-register';
    return (
      <div className="flex min-h-dvh flex-col bg-background text-foreground">
        {header}
        <main className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-16">
          <div className="w-full space-y-5 rounded-xl border border-border bg-surface p-8 text-center shadow-[var(--shadow-sm)]">
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
              {isRegister ? 'Create your Agree2Met account' : 'Sign in to Agree2Met'}
            </h1>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Authentication happens directly on the secure Agree2Met application domain — never on
              this marketing site.
            </p>
            <Button asChild size="lg" className="w-full">
              <a href={isRegister ? GET_STARTED_URL : SIGN_IN_URL}>
                {isRegister ? 'Continue to registration' : 'Continue to sign in'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </Button>
          </div>
        </main>
        {footer}
      </div>
    );
  }

  if (page === 'not-found') {
    return (
      <div className="flex min-h-dvh flex-col bg-background text-foreground">
        {header}
        <main className="mx-auto flex w-full max-w-md flex-1 items-center px-4 py-16">
          <div className="w-full space-y-4 rounded-xl border border-border bg-surface p-8 text-center shadow-[var(--shadow-sm)]">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
              404
            </p>
            <h1 className="text-xl font-semibold text-foreground">Page not found</h1>
            <p className="text-[13px] text-muted-foreground">
              The page you requested doesn’t exist on this site.
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => navigateLocal('/', 'home')}
              >
                Back to home
              </Button>
              <Button asChild>
                <a href={SIGN_IN_URL}>Sign in</a>
              </Button>
            </div>
          </div>
        </main>
        {footer}
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      {header}

      <main className="flex-1">
        {/* Hero */}
        <section
          aria-labelledby="landing-hero-title"
          className="relative overflow-hidden pb-20 pt-16 sm:pb-24 sm:pt-24"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:24px_24px] opacity-55 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]"
          />

          <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto mb-14 max-w-3xl space-y-6 text-center sm:mb-16">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/90 px-3 py-1 font-mono text-[11px] font-normal text-muted-foreground shadow-[var(--shadow-xs)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]" aria-hidden="true" />
                Agree2Met · Public Beta v2.0 · Full workspace now live
              </div>

              <h1
                id="landing-hero-title"
                className="text-balance text-[36px] font-semibold leading-[1.06] tracking-[-0.035em] text-foreground sm:text-[52px] lg:text-[58px]"
              >
                Clear agreements, from first draft to signature.
              </h1>

              <p className="text-pretty mx-auto max-w-2xl text-[16px] leading-[1.6] text-muted-foreground sm:text-[18px]">
                Draft agreements with starter clauses, track version history, collect consent-first
                multi-party signatures, generate PDF completion certificates, and manage your
                private document vault in one workspace.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <Button asChild size="lg">
                  <a href={GET_STARTED_URL}>
                    Get started
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </a>
                </Button>
                <Button asChild size="lg" variant="outline" className="bg-surface">
                  <a href={SIGN_IN_URL}>Sign in</a>
                </Button>
              </div>

              <p className="text-xs text-muted-foreground">
                Illustrative interface preview below ·{' '}
                <a href="#availability" className="font-medium text-primary hover:underline">
                  See what’s live &amp; beta limitations in v2.0
                </a>
              </p>
            </div>

            <ProductPreview />
          </div>
        </section>

        <BetaAvailabilitySection />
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

        {/* Final CTA */}
        <section className="border-t border-border py-20 sm:py-24">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="relative overflow-hidden rounded-2xl border border-border bg-surface px-6 py-14 text-center shadow-[var(--shadow-sm)] sm:px-12 sm:py-16">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-56 max-w-xl rounded-full bg-[radial-gradient(ellipse_at_center,color-mix(in_oklch,var(--primary),transparent_86%),transparent_70%)]"
              />
              <div className="relative mx-auto max-w-2xl space-y-5">
                <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--primary)]">
                  Agree2Met · Public Beta v2.0
                </p>
                <h2 className="text-balance text-[28px] font-semibold leading-[1.12] tracking-[-0.03em] text-foreground sm:text-[38px]">
                  Create your private Agree2Met workspace today.
                </h2>
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  Free during limited Public Beta. Real email/password or Google sign-in, full
                  agreement lifecycle, multi-party signing, PDF completion certificates, and
                  fail-closed document quarantine — zero mock data.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <Button asChild size="lg">
                    <a href={GET_STARTED_URL}>
                      Create free account
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </a>
                  </Button>
                  <Button asChild size="lg" variant="outline" className="bg-surface">
                    <a href={SIGN_IN_URL}>Sign in</a>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {footer}
    </div>
  );
}
