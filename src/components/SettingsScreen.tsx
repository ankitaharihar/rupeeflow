import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ChevronRight,
  Code2,
  Download,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Expense, ThemeMode } from '../types/expense';
import { formatINR } from '../utils/format';
import { getTodayISO } from '../utils/dates';
import { downloadCSV, expensesToCSV, parseExpensesCSV } from '../utils/csv';
import { getUserFriendlyFirestoreError } from '../firebase';
import {
  fetchAllExpenses,
  getExpenseSummaryStats,
  type ExpenseSummaryStats,
} from '../services/expenses';
import { MAX_MONTHLY_BUDGET } from '../services/userProfile';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsScreenProps {
  userId: string;
  userEmail: string | null;
  monthlyBudget: number;
  budgetLoading: boolean;
  onSaveBudget: (amount: number) => Promise<void>;
  themeMode: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  onSignOut: () => Promise<void>;
  onImportExpenses: (
    imported: Expense[],
    mode: 'merge' | 'replace',
    skipped: number
  ) => Promise<void>;
  onClearAll: () => Promise<void>;
  onNotify: (message: string) => void;
  onOpenAndroidCode: () => void;
}

export function SettingsScreen({
  userId,
  userEmail,
  monthlyBudget,
  budgetLoading,
  onSaveBudget,
  themeMode,
  onChangeTheme,
  onSignOut,
  onImportExpenses,
  onClearAll,
  onNotify,
  onOpenAndroidCode,
}: SettingsScreenProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busyAction, setBusyAction] = useState<
    'none' | 'export' | 'import' | 'clear' | 'signout' | 'budget'
  >('none');
  const [budgetInput, setBudgetInput] = useState(() =>
    monthlyBudget > 0 ? String(monthlyBudget) : ''
  );
  const [budgetError, setBudgetError] = useState('');
  const [stats, setStats] = useState<ExpenseSummaryStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState('');
  const [statsRefreshKey, setStatsRefreshKey] = useState(0);
  const [pendingImport, setPendingImport] = useState<{
    expenses: Expense[];
    skipped: number;
    fileName: string;
  } | null>(null);

  useEffect(() => {
    setBudgetInput(monthlyBudget > 0 ? String(monthlyBudget) : '');
  }, [monthlyBudget]);

  useEffect(() => {
    let active = true;
    setStatsLoading(true);
    setStatsError('');
    getExpenseSummaryStats(userId)
      .then((result) => {
        if (!active) return;
        setStats(result);
        setStatsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setStatsLoading(false);
        setStatsError(
          getUserFriendlyFirestoreError(err, 'Could not load account totals right now.')
        );
      });
    return () => {
      active = false;
    };
  }, [userId, statsRefreshKey]);

  const totalCount = stats?.totalCount ?? 0;
  const totalAmount = stats?.totalAmount ?? 0;

  const handleExport = async () => {
    if (busyAction !== 'none') return;
    setBusyAction('export');
    try {
      const allExpenses = await fetchAllExpenses(userId);
      if (allExpenses.length === 0) {
        onNotify('No expenses to export');
        return;
      }
      const csv = expensesToCSV(allExpenses);
      downloadCSV(csv, `rupeeflow-expenses-${getTodayISO()}.csv`);
      onNotify(`Exported ${allExpenses.length} expenses to CSV`);
    } catch (err) {
      onNotify(
        getUserFriendlyFirestoreError(err, 'Could not export expenses. Please try again.')
      );
    } finally {
      setBusyAction('none');
    }
  };

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = parseExpensesCSV(text);
      if (result.expenses.length === 0) {
        onNotify('No valid expense rows found in that CSV file');
        return;
      }
      setPendingImport({
        expenses: result.expenses,
        skipped: result.skipped,
        fileName: file.name,
      });
    } catch {
      onNotify('Could not read that CSV file');
    }
  };

  const handleConfirmImport = async (mode: 'merge' | 'replace') => {
    if (!pendingImport || busyAction !== 'none') return;
    setBusyAction('import');
    try {
      await onImportExpenses(pendingImport.expenses, mode, pendingImport.skipped);
      setPendingImport(null);
      setStatsRefreshKey((k) => k + 1);
    } catch (err) {
      onNotify(
        getUserFriendlyFirestoreError(err, 'Could not import expenses. Please try again.')
      );
    } finally {
      setBusyAction('none');
    }
  };

  const handleConfirmClear = async () => {
    if (busyAction !== 'none') return;
    setBusyAction('clear');
    try {
      await onClearAll();
      setConfirmClear(false);
      setStats({ totalCount: 0, totalAmount: 0 });
    } catch (err) {
      onNotify(
        getUserFriendlyFirestoreError(err, 'Could not clear expenses. Please try again.')
      );
    } finally {
      setBusyAction('none');
    }
  };

  const handleSignOutClick = async () => {
    if (busyAction !== 'none') return;
    setBusyAction('signout');
    try {
      await onSignOut();
    } catch {
      onNotify('Could not sign out. Please try again.');
    } finally {
      setBusyAction('none');
    }
  };

  const handleSaveBudgetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busyAction !== 'none' || budgetLoading) return;
    setBudgetError('');

    const raw = budgetInput.trim();
    let parsed = 0;
    if (raw !== '') {
      parsed = Number(raw);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_MONTHLY_BUDGET) {
        setBudgetError('Enter a budget between ₹0 and ₹1,00,00,000.');
        return;
      }
      parsed = Math.round(parsed * 100) / 100;
    }

    setBusyAction('budget');
    try {
      await onSaveBudget(parsed);
      setBudgetInput(parsed > 0 ? String(parsed) : '');
    } catch (err) {
      setBudgetError(
        getUserFriendlyFirestoreError(err, 'Could not save monthly budget. Please try again.')
      );
    } finally {
      setBusyAction('none');
    }
  };

  const handleClearBudget = async () => {
    if (busyAction !== 'none' || budgetLoading) return;
    setBudgetError('');
    if (monthlyBudget <= 0) {
      setBudgetInput('');
      return;
    }
    setBusyAction('budget');
    try {
      await onSaveBudget(0);
      setBudgetInput('');
    } catch (err) {
      setBudgetError(
        getUserFriendlyFirestoreError(err, 'Could not clear monthly budget. Please try again.')
      );
    } finally {
      setBusyAction('none');
    }
  };

  const themeOptions: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: 'System', icon: Monitor },
  ];

  const isBusy = busyAction !== 'none';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 space-y-5 pb-[max(6rem,calc(env(safe-area-inset-bottom)+4rem))]">
      {/* Account */}
      <section className="rounded-2xl bg-white dark:bg-[#151D30] p-4 sm:p-5 shadow-sm border border-slate-200/70 dark:border-slate-800">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Account
        </h2>
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Signed in with Google
            </p>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
              {userEmail || 'Google account'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOutClick}
            disabled={isBusy}
            className="h-10 px-4 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {busyAction === 'signout' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LogOut className="w-4 h-4" />
            )}
            <span>Sign out</span>
          </button>
        </div>
      </section>

      {/* Monthly Budget */}
      <section className="rounded-2xl bg-white dark:bg-[#151D30] p-4 sm:p-5 shadow-sm border border-slate-200/70 dark:border-slate-800">
        <form onSubmit={handleSaveBudgetSubmit} noValidate>
          <label
            htmlFor="monthly-budget-input"
            className="block text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            Monthly budget (₹)
          </label>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {budgetLoading
              ? 'Loading your budget...'
              : monthlyBudget > 0
              ? `Current budget: ${formatINR(monthlyBudget)} / month. Leave empty or enter 0 to remove.`
              : 'Optional. Leave empty or enter 0 for no monthly budget.'}
          </p>

          <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <input
              id="monthly-budget-input"
              type="number"
              inputMode="decimal"
              min={0}
              max={MAX_MONTHLY_BUDGET}
              step="any"
              placeholder="No budget set"
              value={budgetInput}
              onChange={(e) => {
                setBudgetInput(e.target.value);
                if (budgetError) setBudgetError('');
              }}
              disabled={budgetLoading || busyAction === 'budget'}
              className="flex-1 h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#153E75] dark:focus:ring-blue-400 disabled:opacity-60"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={budgetLoading || isBusy}
                className="flex-1 sm:flex-none h-11 px-5 rounded-full bg-[#153E75] hover:bg-[#10305B] dark:bg-blue-500 dark:hover:bg-blue-400 text-white dark:text-slate-950 text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {busyAction === 'budget' && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{busyAction === 'budget' ? 'Saving...' : 'Save'}</span>
              </button>
              {(monthlyBudget > 0 || budgetInput.trim().length > 0) && (
                <button
                  type="button"
                  onClick={handleClearBudget}
                  disabled={budgetLoading || isBusy}
                  className="h-11 px-4 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {budgetError && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400 mt-2">
              {budgetError}
            </p>
          )}
        </form>
      </section>

      {/* Install App (shown when installable or on iOS outside standalone) */}
      <PWAInstallButton variant="settings" />

      {/* Appearance */}
      <section className="rounded-2xl bg-white dark:bg-[#151D30] p-4 sm:p-5 shadow-sm border border-slate-200/70 dark:border-slate-800">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Appearance
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
          Choose light mode, dark mode, or follow your device setting.
        </p>

        <div className="grid grid-cols-3 gap-2">
          {themeOptions.map(({ value, label, icon: Icon }) => {
            const active = themeMode === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => onChangeTheme(value)}
                className={`h-12 rounded-xl flex items-center justify-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#153E75] text-white dark:bg-blue-500 dark:text-slate-950 shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Backup & CSV */}
      <section className="rounded-2xl bg-white dark:bg-[#151D30] shadow-sm border border-slate-200/70 dark:border-slate-800 overflow-hidden">
        <div className="p-4 sm:p-5 pb-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Backup & restore
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Expenses sync securely to your Google account in Cloud Firestore. Export or import CSV anytime for a full-account backup.
          </p>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          <button
            type="button"
            onClick={handleExport}
            disabled={isBusy || (!statsLoading && totalCount === 0)}
            className="w-full px-4 sm:px-5 py-4 min-h-[64px] flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-[#E8F0FE] dark:bg-blue-950/60 text-[#153E75] dark:text-blue-300 flex items-center justify-center shrink-0">
              {busyAction === 'export' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Download className="w-5 h-5" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {busyAction === 'export' ? 'Preparing CSV backup...' : 'Export to CSV'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {statsLoading
                  ? 'Checking saved expenses...'
                  : totalCount > 0
                  ? `Download all ${totalCount} ${totalCount === 1 ? 'expense' : 'expenses'} as CSV`
                  : 'Add expenses first to export a backup'}
              </p>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isBusy}
            className="w-full px-4 sm:px-5 py-4 min-h-[64px] flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Import from CSV
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                Restore a CSV backup directly into your cloud account
              </p>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileSelected}
            className="hidden"
          />
        </div>
      </section>

      {/* Cloud Data Summary (server-side aggregation) */}
      <section className="rounded-2xl bg-white dark:bg-[#151D30] shadow-sm border border-slate-200/70 dark:border-slate-800 overflow-hidden">
        <div className="p-4 sm:p-5 pb-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Account data
          </h2>
          {statsLoading ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading totals...</span>
            </p>
          ) : statsError ? (
            <p className="text-xs text-red-600 dark:text-red-400 mt-1">
              {statsError}
            </p>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {totalCount} saved {totalCount === 1 ? 'expense' : 'expenses'} · Total {formatINR(totalAmount)}
            </p>
          )}
        </div>

        <div className="border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            disabled={statsLoading || totalCount === 0 || isBusy}
            className="w-full px-4 sm:px-5 py-4 min-h-[60px] flex items-center gap-3.5 text-left hover:bg-red-50/70 dark:hover:bg-red-950/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-red-700 dark:text-red-400">
                Clear all expenses
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Permanently delete all saved records from your account
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* Native Android Source Code */}
      <section className="rounded-2xl bg-white dark:bg-[#151D30] shadow-sm border border-slate-200/70 dark:border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={onOpenAndroidCode}
          className="w-full p-5 min-h-[72px] flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
        >
          <div className="w-10 h-10 rounded-full bg-[#FCE8F1] dark:bg-pink-950/50 text-[#C2185B] dark:text-pink-300 flex items-center justify-center shrink-0">
            <Code2 className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Android source code (Kotlin & Jetpack Compose)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Browse and copy the native Room, ViewModel, and Compose files
            </p>
          </div>
          <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
        </button>
      </section>

      {/* Inline Confirm Clear Dialog */}
      {confirmClear && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => !isBusy && setConfirmClear(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Clear all expenses"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#151D30] p-6 shadow-2xl animate-modal-fade"
          >
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Clear all expenses?
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
              This will delete all {totalCount} saved expenses from your account. Export to CSV first if you want a backup.
            </p>
            <div className="flex items-center justify-end gap-2 mt-6">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                disabled={isBusy}
                className="h-11 px-4 rounded-full text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClear}
                disabled={isBusy}
                className="h-11 px-5 rounded-full text-sm font-semibold bg-red-600 hover:bg-red-700 text-white cursor-pointer flex items-center gap-2 disabled:opacity-70"
              >
                {busyAction === 'clear' && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{busyAction === 'clear' ? 'Clearing...' : 'Clear all'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import Mode Dialog */}
      {pendingImport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => !isBusy && setPendingImport(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Import CSV expenses"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#151D30] p-6 shadow-2xl animate-modal-fade"
          >
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Import {pendingImport.expenses.length} expenses
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
              From <span className="font-medium">{pendingImport.fileName}</span>.
              {pendingImport.skipped > 0
                ? ` ${pendingImport.skipped} invalid row${pendingImport.skipped === 1 ? '' : 's'} will be skipped.`
                : ''}
            </p>
            <div className="flex flex-col gap-2 mt-6">
              <button
                type="button"
                onClick={() => handleConfirmImport('merge')}
                disabled={isBusy}
                className="w-full h-11 rounded-full text-sm font-semibold bg-[#153E75] hover:bg-[#10305B] text-white cursor-pointer flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {busyAction === 'import' && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{busyAction === 'import' ? 'Importing...' : 'Add to existing expenses'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleConfirmImport('replace')}
                disabled={isBusy}
                className="w-full h-11 rounded-full text-sm font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 cursor-pointer disabled:opacity-50"
              >
                Replace existing expenses
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                disabled={isBusy}
                className="w-full h-10 rounded-full text-sm font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
