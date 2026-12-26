import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  useRouterState,
  type ErrorComponentProps,
} from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import '../styles.css';
import { WorkspaceProvider, isPublicSigningPathname } from '../context/Workspace';

const LazyShell = lazy(() =>
  import('../components/demo/Shell').then((m) => ({ default: m.Shell })),
);

function NotFoundComponent() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-border bg-surface p-8 text-center shadow-[var(--shadow-sm)]">
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
          404
        </p>
        <h1 className="mt-2 text-xl font-semibold tracking-[-0.02em] text-foreground">
          Page not found
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          The page you’re looking for doesn’t exist or has moved.
        </p>
        <div className="mt-6">
          <Link to="/" className="inline-flex min-h-7 items-center gap-1.5 text-xs font-medium text-primary hover:underline">
            Back to Agree2Met →
          </Link>
        </div>
      </div>
    </main>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  useEffect(() => {
    console.error('[Root ErrorComponent caught an error]:', error);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4 py-12">
      <div
        role="alert"
        className="w-full max-w-md rounded-xl border border-border bg-surface p-8 text-center shadow-[var(--shadow-sm)]"
      >
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground">
          This page didn’t load
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          Something interrupted rendering. Try reloading this view or return to the homepage.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            className="inline-flex h-9 items-center justify-center rounded-md bg-[var(--primary-solid)] px-4 text-[13px] font-medium text-[var(--primary-solid-foreground)] hover:bg-[var(--primary-solid-hover)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              void router.invalidate();
              reset();
            }}
          >
            Try again
          </button>
          <Link to="/" className="inline-flex min-h-7 items-center gap-1.5 text-xs font-medium text-primary hover:underline">
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Agree2Met · Digital agreements' },
      { name: 'description', content: 'A considered home for every agreement.' },
      { property: 'og:title', content: 'Agree2Met · Digital agreements' },
      { property: 'og:description', content: 'A considered home for every agreement.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
    links: [
      { rel: 'icon', href: '/favicon.ico', type: 'image/x-icon' },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  const path = useRouterState({ select: (r) => r.location.pathname });
  const workspace =
    path === '/app' ||
    path.startsWith('/app/') ||
    path === '/account';
  const skipSessionBootstrap = isPublicSigningPathname(path);

  return (
    <QueryClientProvider client={queryClient}>
      <WorkspaceProvider skipSessionBootstrap={skipSessionBootstrap}>
        {workspace ? (
          hydrated ? (
            <Suspense fallback={<div className="min-h-dvh bg-background" role="status" aria-label="Loading workspace" />}>
              <LazyShell>
                <Outlet />
              </LazyShell>
            </Suspense>
          ) : (
            <div className="min-h-dvh bg-background" role="status" aria-label="Loading workspace" />
          )
        ) : (
          <Outlet />
        )}
      </WorkspaceProvider>
    </QueryClientProvider>
  );
}
