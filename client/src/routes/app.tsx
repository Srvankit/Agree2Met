import { createFileRoute, Outlet } from '@tanstack/react-router';
import { RequireAuth } from '@/components/demo/RequireAuth';

export const Route = createFileRoute('/app')({
  ssr: false,
  component: () => (
    <RequireAuth>
      <Outlet />
    </RequireAuth>
  ),
});
