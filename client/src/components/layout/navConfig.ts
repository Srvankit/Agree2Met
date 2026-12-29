import {
  LayoutDashboard,
  Files,
  FileText,
  Layers3,
  CalendarDays,
  Bell,
  Archive,
  ChartNoAxesCombined,
  Users,
  Sparkles,
  Settings,
  UserCircle2,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  label: string;
  key: string;
  to: string;
  params?: { page: string };
  icon: LucideIcon;
  keywords?: string[];
}

export interface NavGroup {
  id: 'workspace' | 'management' | 'account';
  label: string;
  items: NavItem[];
}

/**
 * Authoritative navigation configuration matching ONLY verified existing routes.
 * Do not add unsupported routes here.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      { label: 'Dashboard', key: 'dashboard', to: '/app', icon: LayoutDashboard, keywords: ['home', 'overview'] },
      { label: 'Agreements', key: 'agreements', to: '/app/$page', params: { page: 'agreements' }, icon: Files, keywords: ['contracts', 'deals'] },
      { label: 'Documents', key: 'documents', to: '/app/$page', params: { page: 'documents' }, icon: FileText, keywords: ['pdfs', 'attachments', 'library'] },
      ...(import.meta.env.VITE_BETA_V2 === 'true'
        ? [{ label: 'Personal Vault', key: 'vault', to: '/app/$page', params: { page: 'vault' }, icon: ShieldCheck, keywords: ['vault', 'quarantine', 'personal', 'uploads'] }]
        : []),
      { label: 'Templates', key: 'templates', to: '/app/$page', params: { page: 'templates' }, icon: Layers3, keywords: ['categories', 'clauses'] },
      { label: 'Deadlines', key: 'deadlines', to: '/app/$page', params: { page: 'deadlines' }, icon: CalendarDays, keywords: ['calendar', 'reminders'] },
      { label: 'Notifications', key: 'notifications', to: '/app/$page', params: { page: 'notifications' }, icon: Bell, keywords: ['alerts', 'inbox'] },
      { label: 'Archive', key: 'archive', to: '/app/$page', params: { page: 'archive' }, icon: Archive, keywords: ['archived'] },
    ],
  },
  {
    id: 'management',
    label: 'Management',
    items: [
      { label: 'Analytics', key: 'analytics', to: '/app/$page', params: { page: 'analytics' }, icon: ChartNoAxesCombined, keywords: ['reports', 'metrics'] },
      { label: 'Team', key: 'team', to: '/app/$page', params: { page: 'team' }, icon: Users, keywords: ['members', 'invitations', 'roles'] },
      { label: 'AI Assistant', key: 'ai', to: '/app/$page', params: { page: 'ai' }, icon: Sparkles, keywords: ['draft', 'summarize', 'risks'] },
    ],
  },
  {
    id: 'account',
    label: 'Account',
    items: [
      { label: 'Settings', key: 'settings', to: '/app/$page', params: { page: 'settings' }, icon: Settings, keywords: ['preferences', 'theme', 'security'] },
      { label: 'My Account', key: 'account', to: '/account', icon: UserCircle2, keywords: ['profile', 'password', 'sessions'] },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

export function getActiveNavKey(pathname: string): string {
  if (pathname === '/account' || pathname.startsWith('/account/')) return 'account';
  if (pathname === '/app' || pathname === '/app/') return 'dashboard';
  const seg = pathname.split('/')[2];
  return seg || 'dashboard';
}

export function getPageBreadcrumbLabel(activeKey: string): string {
  if (activeKey === 'new') return 'New agreement';
  return ALL_NAV_ITEMS.find((i) => i.key === activeKey)?.label ?? 'Agreements';
}
