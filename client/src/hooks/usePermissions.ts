import { useWorkspace } from '@/context/Workspace';
import { isRealMode, isServiceReal } from '@/services/serviceMode';
import { canManage, canWrite } from '@/domain/lifecycle';

export interface WorkspacePermissions {
  role: string;
  isRealSession: boolean;
  canWrite: boolean;
  canManage: boolean;
  isViewer: boolean;
  isOwner: boolean;
  isAdmin: boolean;
}

/**
 * Single authoritative UI permission selector derived strictly from
 * authenticated user.role in real mode and demoRole only in demo mode.
 */
export function usePermissions(): WorkspacePermissions {
  const ws = useWorkspace() as any;
  const user = ws?.user;
  const demoRole = ws?.data?.demoRole;
  const realAuthActive = isRealMode() || isServiceReal('auth');
  const isRealSession = Boolean(user && user.id !== 'usr-demo-01');

  const rawRole = realAuthActive
    ? (isRealSession ? user?.role || 'VIEWER' : 'VIEWER')
    : (user?.role || demoRole || 'Member');

  const role = String(rawRole).toUpperCase();

  return {
    role,
    isRealSession,
    canWrite: canWrite(role),
    canManage: canManage(role),
    isViewer: role === 'VIEWER',
    isOwner: role === 'OWNER',
    isAdmin: role === 'OWNER' || role === 'ADMIN',
  };
}
