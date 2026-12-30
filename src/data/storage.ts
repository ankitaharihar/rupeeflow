import {
  CATEGORIES,
  type Expense,
  type ExpenseCategory,
  type PeriodTab,
  type ThemeMode,
} from '../types/expense';

const THEME_KEY = 'rupeeflow_theme_v1';
const LAST_WEEK_DISMISSED_KEY = 'rupeeflow_last_week_dismissed_v1';
const VIEW_STATE_KEY = 'rupeeflow_view_state_v1';
const EXPENSE_DRAFT_KEY = 'rupeeflow_expense_draft_v1';

const VALID_PERIODS: readonly PeriodTab[] = ['Today', 'Week', 'Month', 'Year'];
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface SavedViewState {
  view: 'reports' | 'settings';
  period: PeriodTab;
  offset: number;
}

export interface SavedExpenseDraft {
  mode: 'add' | 'edit';
  editingExpense: Expense | null;
  amount: string;
  category: ExpenseCategory;
  note: string;
  date: string;
}

function isValidCategory(value: unknown): value is ExpenseCategory {
  return typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value);
}

function isValidExpense(value: unknown): value is Expense {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.amount === 'number' &&
    Number.isFinite(candidate.amount) &&
    candidate.amount > 0 &&
    isValidCategory(candidate.category) &&
    typeof candidate.note === 'string' &&
    typeof candidate.date === 'string' &&
    ISO_DATE_RE.test(candidate.date)
  );
}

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

export function loadViewState(): SavedViewState | null {
  try {
    const raw = sessionStorage.getItem(VIEW_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedViewState> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    const view = parsed.view === 'settings' ? 'settings' : 'reports';
    const period: PeriodTab =
      typeof parsed.period === 'string' && (VALID_PERIODS as readonly string[]).includes(parsed.period)
        ? (parsed.period as PeriodTab)
        : 'Today';
    const offset =
      typeof parsed.offset === 'number' && Number.isFinite(parsed.offset)
        ? Math.min(0, Math.trunc(parsed.offset))
        : 0;

    return { view, period, offset };
  } catch {
    return null;
  }
}

export function saveViewState(state: SavedViewState): void {
  try {
    sessionStorage.setItem(VIEW_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors safely
  }
}

export function loadExpenseDraft(): SavedExpenseDraft | null {
  try {
    const raw = sessionStorage.getItem(EXPENSE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedExpenseDraft> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    const mode = parsed.mode === 'edit' ? 'edit' : parsed.mode === 'add' ? 'add' : null;
    if (!mode) return null;

    let editingExpense: Expense | null = null;
    if (mode === 'edit') {
      if (!isValidExpense(parsed.editingExpense)) return null;
      editingExpense = parsed.editingExpense;
    }

    const amount = typeof parsed.amount === 'string' ? parsed.amount : '';
    const category: ExpenseCategory = isValidCategory(parsed.category) ? parsed.category : 'Food';
    const note = typeof parsed.note === 'string' ? parsed.note.slice(0, 120) : '';
    const date = typeof parsed.date === 'string' && ISO_DATE_RE.test(parsed.date) ? parsed.date : '';

    return { mode, editingExpense, amount, category, note, date };
  } catch {
    return null;
  }
}

export function saveExpenseDraft(draft: SavedExpenseDraft): void {
  try {
    sessionStorage.setItem(EXPENSE_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage errors safely
  }
}

export function clearExpenseDraft(): void {
  try {
    sessionStorage.removeItem(EXPENSE_DRAFT_KEY);
  } catch {
    // Ignore storage errors safely
  }
}

export function clearSessionState(): void {
  try {
    sessionStorage.removeItem(VIEW_STATE_KEY);
    sessionStorage.removeItem(EXPENSE_DRAFT_KEY);
  } catch {
    // Ignore storage errors safely
  }
}
