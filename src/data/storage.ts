import type { ThemeMode } from '../types/expense';

const THEME_KEY = 'rupeeflow_theme_v1';
const LAST_WEEK_DISMISSED_KEY = 'rupeeflow_last_week_dismissed_v1';

export function loadThemeMode(): ThemeMode {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
    return 'light';
  } catch {
    return 'light';
  }
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    // Ignore storage quota errors safely
  }
}

export function loadDismissedLastWeek(): string | null {
  try {
    const val = localStorage.getItem(LAST_WEEK_DISMISSED_KEY);
    return typeof val === 'string' && val.length > 0 ? val : null;
  } catch {
    return null;
  }
}

export function saveDismissedLastWeek(weekMondayISO: string): void {
  try {
    localStorage.setItem(LAST_WEEK_DISMISSED_KEY, weekMondayISO);
  } catch {
    // Ignore storage quota errors safely
  }
}
