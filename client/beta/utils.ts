import type { BetaUser, VaultDocument } from './betaApi';

export type BetaView =
  | 'landing'
  | 'login'
  | 'register'
  | 'verify'
  | 'forgot'
  | 'reset'
  | 'app'
  | 'vault'
  | 'settings';

export const MARKETING_HOME_URL = 'https://agree-2-met.netlify.app';

export function getInitialView(pathname = window.location.pathname): BetaView {
  if (pathname.startsWith('/verify-email')) return 'verify';
  if (pathname.startsWith('/reset-password')) return 'reset';
  if (pathname.startsWith('/forgot-password')) return 'forgot';
  if (pathname.startsWith('/login')) return 'login';
  if (pathname.startsWith('/register')) return 'register';
  if (pathname.startsWith('/app/settings')) return 'settings';
  if (pathname.startsWith('/app/vault')) return 'vault';
  if (pathname.startsWith('/app')) return 'app';
  return 'landing';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function getUserDisplayName(user: BetaUser | null): string {
  if (!user) return '';
  const profileName =
    user.profile?.displayName?.trim() ||
    `${user.profile?.firstName ?? ''} ${user.profile?.lastName ?? ''}`.trim();
  return profileName || user.email;
}

export function getUserInitials(user: BetaUser | null): string {
  const name = getUserDisplayName(user).trim();
  if (!name) return 'A';
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0]?.[0] ?? '';
    const last = parts[parts.length - 1]?.[0] ?? '';
    return `${first}${last}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function scanStatusMeta(status: VaultDocument['scanStatus']): {
  label: string;
  shortLabel: string;
  toneClass: string;
  dotClass: string;
  description: string;
} {
  if (status === 'CLEAN') {
    return {
      label: 'Clean — Available',
      shortLabel: 'Clean',
      toneClass:
        'border-[color-mix(in_oklch,var(--success),transparent_72%)] bg-[var(--success-bg)] text-[var(--success)]',
      dotClass: 'bg-[var(--success)]',
      description: 'Passed malware scanning and ready for short-lived signed download.',
    };
  }
  if (status === 'PENDING_SCAN') {
    return {
      label: 'Pending security scan',
      shortLabel: 'Pending scan',
      toneClass:
        'border-[color-mix(in_oklch,var(--warning),transparent_70%)] bg-[var(--warning-bg)] text-[var(--warning)]',
      dotClass: 'bg-[var(--warning)]',
      description: 'Held in private quarantine until ClamAV clears this file.',
    };
  }
  if (status === 'INFECTED') {
    return {
      label: 'Blocked — Malware detected',
      shortLabel: 'Infected',
      toneClass:
        'border-[color-mix(in_oklch,var(--danger),transparent_72%)] bg-[var(--danger-bg)] text-[var(--danger)]',
      dotClass: 'bg-[var(--danger)]',
      description: 'Permanently blocked and removed from quarantine.',
    };
  }
  return {
    label: 'Scan error — Blocked',
    shortLabel: 'Scan error',
    toneClass:
      'border-[color-mix(in_oklch,var(--danger),transparent_72%)] bg-[var(--danger-bg)] text-[var(--danger)]',
    dotClass: 'bg-[var(--danger)]',
    description: 'Could not verify clean status; download remains fail-closed.',
  };
}

export function mimeShortLabel(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('pdf')) return 'PDF';
  if (lower.includes('wordprocessingml') || lower.includes('msword')) return 'DOCX';
  if (lower.includes('spreadsheetml') || lower.includes('excel')) return 'XLSX';
  if (lower.includes('png')) return 'PNG';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'JPEG';
  if (lower.includes('text/plain')) return 'TXT';
  return 'FILE';
}
