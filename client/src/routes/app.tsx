import { createFileRoute, Outlet } from '@tanstack/react-router';
import { RequireAuth } from '@/components/demo/RequireAuth';

export const Route = createFileRoute('/app')({
  ssr: false,
  head: () => ({
    meta: [{ name: 'robots', content: 'noindex, nofollow' }],
  }),
  component: () => (
    <RequireAuth>
      <Outlet />
    </RequireAuth>
  ),
});
