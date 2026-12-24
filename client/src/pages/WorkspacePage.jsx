import { lazy, Suspense } from 'react';
import { useWorkspace } from '../context/Workspace';
import { Button, EmptyState, Skeleton } from '../components/demo/ui';
import s from './pages.module.css';

const Dashboard = lazy(() => import('./Dashboard').then((m) => ({ default: m.Dashboard })));
const Analytics = lazy(() => import('./Analytics').then((m) => ({ default: m.Analytics })));
const Agreements = lazy(() => import('./Agreements').then((m) => ({ default: m.Agreements })));
const Documents = lazy(() => import('./Documents').then((m) => ({ default: m.Documents })));
const Templates = lazy(() => import('./Templates').then((m) => ({ default: m.Templates })));
const Supporting = lazy(() => import('./Supporting').then((m) => ({ default: m.Supporting })));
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
  else if (page === 'templates') view = <Templates />;
  else if (page === 'settings') view = <Settings />;
  else if (page === 'ai') {
    view = (
      <main className={s.page}>
        <div className={s.heading}>
          <div>
            <h1>AI Assistant</h1>
            <p>A thoughtful second look at your agreements.</p>
          </div>
        </div>
        <AI />
      </main>
    );
  } else if (['deadlines', 'notifications', 'team'].includes(page)) {
    view = <Supporting page={page} />;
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
