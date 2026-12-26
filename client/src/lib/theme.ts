export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'agree2met-theme';

export function isValidThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean = getSystemPrefersDark(),
): ResolvedTheme {
  if (preference === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return preference;
}

/**
 * Computes the next explicit theme when toggling from the quick-toggle button.
 * Fixes the bug where clicking toggle in 'system' mode with OS dark active
 * erroneously switched to 'dark' instead of 'light'.
 */
export function getNextToggledTheme(
  currentPreference: ThemePreference,
  systemPrefersDark: boolean = getSystemPrefersDark(),
): ResolvedTheme {
  const effective = resolveTheme(currentPreference, systemPrefersDark);
  return effective === 'dark' ? 'light' : 'dark';
}

export function readStoredThemePreference(): ThemePreference {
  if (typeof localStorage === 'undefined') return 'system';
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    return isValidThemePreference(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

export function applyThemeToDocument(preference: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(preference);
  if (typeof document !== 'undefined') {
    document.documentElement.dataset['theme'] = resolved;
  }
  return resolved;
}

export function persistThemePreference(preference: ThemePreference): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Ignore storage quota/privacy mode failures
  }
}
