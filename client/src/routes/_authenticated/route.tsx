import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { authService } from '@/services/authService';
import { RequireAuth } from '@/components/demo/RequireAuth';

export const Route = createFileRoute('/_authenticated')({
  ssr: false,
  beforeLoad: async ({ location }) => {
    if (typeof window === 'undefined') return;
    const session = await authService.getSession();
    if (!session) {
      throw redirect({
        to: '/login',
        search: {
          redirect: location.pathname || '/account',
          reason: 'auth_required',
        } as any,
      });
    }
    return { user: session };
  },
  component: () => (
    <RequireAuth>
      <Outlet />
    </RequireAuth>
  ),
});
