import { useState, useEffect } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowRight,
  Sun,
  Moon,
  Menu,
  ChevronDown,
  Briefcase,
  Rocket,
  Building2,
  Repeat,
  Activity,
  ShieldCheck,
  FileText,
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
import { getNextToggledTheme, resolveTheme, type ThemePreference } from '@/lib/theme';
import { cn } from '@/lib/utils';

export interface MarketingHeaderProps {
  isAuthenticated: boolean;
  registrationMode: 'open' | 'invite-only' | 'closed';
  theme: ThemePreference;
  onSelectTheme: (theme: ThemePreference) => void;
}

const PRIMARY_LINKS = [
  { label: 'Features', href: '/#features', hash: '#features' },
  { label: 'How it works', href: '/#how-it-works', hash: '#how-it-works' },
  { label: 'Security', href: '/#security', hash: '#security' },
  { label: 'FAQ', href: '/#faq', hash: '#faq' },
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

export function MarketingHeader({
  isAuthenticated,
  registrationMode,
  theme,
  onSelectTheme,
}: MarketingHeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const effectiveTheme = resolveTheme(theme);
  const isDark = effectiveTheme === 'dark';

  const handleToggleTheme = () => {
    onSelectTheme(getNextToggledTheme(theme));
  };

  const signupLabel =
    import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true'
      ? 'Explore Demo'
      : registrationMode === 'invite-only'
        ? 'Have an invitation? Sign up'
        : 'Get started';

  return (
    <header
      className={cn(
        'sticky top-0 z-[var(--z-header)] w-full transition-[background-color,border-color,box-shadow] duration-200',
        scrolled
          ? 'border-b border-border bg-surface/90 backdrop-blur-md shadow-[var(--shadow-xs)]'
          : 'border-b border-transparent bg-background',
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="inline-flex shrink-0 items-center rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Agree2Met home"
        >
          <BrandLogo variant="horizontal" size="md" decorative />
        </Link>

        {/* Desktop Navigation */}
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1">
          {PRIMARY_LINKS.map((link) => (
            <a
              key={link.hash}
              href={link.hash}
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
                <DropdownMenuItem key={label} asChild className="p-2.5 cursor-pointer">
                  <a href={href} className="flex items-start gap-3">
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
            <DropdownMenuContent align="start" sideOffset={8} className="w-60 p-1.5">
              <DropdownMenuItem asChild className="p-2 cursor-pointer">
                <Link to="/status" className="flex items-center gap-2.5">
                  <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>System status</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="p-2 cursor-pointer">
                <Link to="/privacy" className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>Privacy policy</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="p-2 cursor-pointer">
                <Link to="/terms" className="flex items-center gap-2.5">
                  <FileText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>Terms of use</span>
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={handleToggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
          >
            {isDark ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>

          <div className="hidden sm:flex items-center gap-2">
            {import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true' ? (
              <Button asChild size="sm">
                <Link to="/app">
                  Explore Demo
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            ) : isAuthenticated ? (
              <Button asChild size="sm">
                <Link to="/app">
                  Go to dashboard
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/login">Log in</Link>
                </Button>
                {registrationMode !== 'closed' && (
                  <Button asChild size="sm">
                    <Link to="/register">
                      {signupLabel}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                )}
              </>
            )}
          </div>

          {/* Mobile Menu Drawer */}
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label="Open navigation menu"
                className="lg:hidden h-9 w-9 bg-surface"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[300px] bg-surface border-l border-border p-0 flex flex-col">
              <SheetHeader className="border-b border-border px-5 py-4 text-left">
                <SheetTitle>
                  <BrandLogo variant="horizontal" size="sm" alt="Agree2Met" />
                </SheetTitle>
              </SheetHeader>
              <nav aria-label="Mobile navigation" className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
                <div className="space-y-1">
                  <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
                    Product
                  </p>
                  {PRIMARY_LINKS.map((link) => (
                    <a
                      key={link.hash}
                      href={link.hash}
                      onClick={() => setMobileOpen(false)}
                      className="block rounded-md px-2.5 py-2 text-sm font-medium text-foreground hover:bg-subtle"
                    >
                      {link.label}
                    </a>
                  ))}
                  <a
                    href="#solutions"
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
                  <Link
                    to="/status"
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-md px-2.5 py-2 text-sm text-muted-foreground hover:bg-subtle hover:text-foreground"
                  >
                    System status
                  </Link>
                  <Link
                    to="/privacy"
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-md px-2.5 py-2 text-sm text-muted-foreground hover:bg-subtle hover:text-foreground"
                  >
                    Privacy policy
                  </Link>
                  <Link
                    to="/terms"
                    onClick={() => setMobileOpen(false)}
                    className="block rounded-md px-2.5 py-2 text-sm text-muted-foreground hover:bg-subtle hover:text-foreground"
                  >
                    Terms of use
                  </Link>
                </div>
              </nav>

              <div className="border-t border-border p-4 space-y-2">
                {import.meta.env.VITE_PUBLIC_DEMO_BUILD === 'true' ? (
                  <Button asChild className="w-full" onClick={() => setMobileOpen(false)}>
                    <Link to="/app">
                      Explore Demo
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : isAuthenticated ? (
                  <Button asChild className="w-full" onClick={() => setMobileOpen(false)}>
                    <Link to="/app">
                      Go to dashboard
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : (
                  <>
                    {registrationMode !== 'closed' && (
                      <Button asChild className="w-full" onClick={() => setMobileOpen(false)}>
                        <Link to="/register">
                          {signupLabel}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </Button>
                    )}
                    <Button
                      asChild
                      variant="outline"
                      className="w-full"
                      onClick={() => setMobileOpen(false)}
                    >
                      <Link to="/login">Log in</Link>
                    </Button>
                  </>
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
