import { lazy, Suspense } from 'react';
import { useWorkspace } from '../context/Workspace';
import { Button, EmptyState, Skeleton } from '../components/demo/ui';
import s from './pages.module.css';

const Dashboard = lazy(() => import('./Dashboard').then((m) => ({ default: m.Dashboard })));
const Analytics = lazy(() => import('./Analytics').then((m) => ({ default: m.Analytics })));
const Agreements = lazy(() => import('./Agreements').then((m) => ({ default: m.Agreements })));
const Documents = lazy(() => import('./Documents').then((m) => ({ default: m.Documents })));
const Vault = lazy(() => import('./Vault').then((m) => ({ default: m.Vault })));
const Templates = lazy(() => import('./Templates').then((m) => ({ default: m.Templates })));
const Deadlines = lazy(() => import('./Deadlines').then((m) => ({ default: m.Deadlines })));
const Notifications = lazy(() => import('./Notifications').then((m) => ({ default: m.Notifications })));
const Team = lazy(() => import('./Team').then((m) => ({ default: m.Team })));
const Settings = lazy(() => import('./Settings').then((m) => ({ default: m.Settings })));
const AI = lazy(() => import('./AI').then((m) => ({ default: m.AI })));

export function WorkspacePage({ page = 'dashboard' }) {
  const { error, reset, ready } = useWorkspace();
  if (error) {
    return (
      <main className={s.page}>
        <div className={s.error} role="alert">
          {error}
        </div>
        <Button onClick={reset}>Reset demo</Button>
      </main>
    );
  }
  if (!ready) {
    return (
      <main className={s.page}>
        <Skeleton />
      </main>
    );
  }

  let view = null;
  if (page === 'dashboard') view = <Dashboard />;
  else if (page === 'analytics') view = <Analytics />;
  else if (page === 'agreements' || page === 'archive') view = <Agreements archive={page === 'archive'} />;
  else if (page === 'documents') view = <Documents />;
  else if (page === 'vault' && import.meta.env.VITE_BETA_V2 === 'true') view = <Vault />;
  else if (page === 'templates') view = <Templates />;
  else if (page === 'deadlines') view = <Deadlines />;
  else if (page === 'notifications') view = <Notifications />;
  else if (page === 'team') view = <Team />;
  else if (page === 'settings') view = <Settings />;
  else if (page === 'ai') {
    view = (
      <main className="mx-auto w-full min-w-0 max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="space-y-1">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-[var(--primary)]">
            Intelligence
          </p>
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground leading-tight">
            AI Assistant
          </h1>
          <p className="text-[13px] text-muted-foreground">
            Draft, explain, summarize, and review agreements with privacy redaction. Outputs should be reviewed and do not constitute legal advice.
          </p>
        </div>
        <AI />
      </main>
    );
  } else {
    return (
      <main className={s.page}>
        <EmptyState title="Page not found" text="This workspace page does not exist." />
      </main>
    );
  }

  return (
    <Suspense
      fallback={
        <main className={s.page}>
          <Skeleton />
        </main>
      }
    >
      {view}
    </Suspense>
  );
}
