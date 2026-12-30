import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  ChevronRight,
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
import {
  buildSampleExpensesCSV,
  downloadCSV,
  expensesToCSV,
  parseExpensesCSV,
  SAMPLE_CSV_FILENAME,
} from '../utils/csv';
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
  onDeleteAccount: (onProgress: (label: string) => void) => Promise<void>;
  onImportExpenses: (
    imported: Expense[],
    mode: 'merge' | 'replace',
    skipped: number
  ) => Promise<void>;
  onClearAll: () => Promise<void>;
  onNotify: (message: string) => void;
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
  onDeleteAccount,
  onImportExpenses,
  onClearAll,
  onNotify,
}: SettingsScreenProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteStatus, setDeleteStatus] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [busyAction, setBusyAction] = useState<
    'none' | 'export' | 'import' | 'clear' | 'signout' | 'budget' | 'delete'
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
        onNotify(
          'No valid rows found. Expected header: date,amount,category,note and date format YYYY-MM-DD.'
        );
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

  const handleDownloadSampleCSV = () => {
    downloadCSV(buildSampleExpensesCSV(), SAMPLE_CSV_FILENAME);
    onNotify(`Downloaded ${SAMPLE_CSV_FILENAME}`);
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

  const openDeleteModal = () => {
    setDeleteConfirmText('');
    setDeleteError('');
    setDeleteStatus('');
    setDeleteModalOpen(true);
  };

  const handleConfirmDeleteAccount = async () => {
    if (busyAction !== 'none' || deleteConfirmText !== 'DELETE') return;
    setDeleteError('');
    setDeleteStatus('Confirming your Google account...');
    setBusyAction('delete');
    try {
      await onDeleteAccount((label) => setDeleteStatus(label));
      setDeleteModalOpen(false);
    } catch (err) {
      setDeleteStatus('');
      setDeleteError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not delete your account. Please try again.'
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
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 space-y-4 sm:space-y-5 pb-[max(6rem,calc(env(safe-area-inset-bottom)+4rem))]">
      {/* Account */}
      <section className="rf-card p-4 sm:p-6 animate-card-in stagger-1">
        <h2 className="text-base font-semibold text-[var(--rf-text)]">
          Account
        </h2>
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-[var(--rf-muted)]">
              Signed in with Google
            </p>
            <p className="text-sm font-medium text-[var(--rf-text)] truncate mt-0.5">
              {userEmail || 'Google account'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOutClick}
            disabled={isBusy}
            className="h-10 px-4 rounded-xl rf-btn-secondary text-xs sm:text-sm font-medium flex items-center gap-2 rf-press cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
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
      <section className="rf-card p-4 sm:p-6 animate-card-in stagger-2">
        <form onSubmit={handleSaveBudgetSubmit} noValidate>
          <label
            htmlFor="monthly-budget-input"
            className="block text-base font-semibold text-[var(--rf-text)]"
          >
            Monthly budget (₹)
          </label>
          <p className="text-xs text-[var(--rf-muted)] mt-1">
            {budgetLoading
              ? 'Loading your budget...'
              : monthlyBudget > 0
              ? `Current budget: ${formatINR(monthlyBudget)} / month. Leave empty or enter 0 to remove.`
              : 'Optional. Leave empty or enter 0 for no monthly budget.'}
          </p>

          <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative w-full sm:flex-1">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-semibold text-[var(--rf-primary-text)] select-none"
              >
                ₹
              </span>
              <input
                id="monthly-budget-input"
                type="text"
                inputMode="decimal"
                pattern="[0-9]*[.,]?[0-9]*"
                autoComplete="off"
                placeholder="e.g. 15000"
                value={budgetInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  const withNormalizedDecimal =
                    !raw.includes('.') && (raw.match(/,/g) || []).length === 1
                      ? raw.replace(',', '.')
                      : raw.replace(/,/g, '');
                  const cleaned = withNormalizedDecimal.replace(/[^0-9.]/g, '');
                  const dotIdx = cleaned.indexOf('.');
                  const normalized =
                    dotIdx >= 0
                      ? cleaned.slice(0, dotIdx + 1) + cleaned.slice(dotIdx + 1).replace(/\./g, '')
                      : cleaned;
                  const [intPartRaw, decPart] = normalized.split('.');
                  const intPart = intPartRaw.replace(/^0+(?=\d)/, '').slice(0, 8);
                  const nextValue =
                    decPart !== undefined ? `${intPart || '0'}.${decPart.slice(0, 2)}` : intPart;
                  setBudgetInput(nextValue);
                  if (budgetError) setBudgetError('');
                }}
                disabled={budgetLoading || busyAction === 'budget'}
                className="rf-input block w-full pl-9 pr-4 text-base font-medium tabular-nums disabled:opacity-60"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={budgetLoading || isBusy}
                className="flex-1 sm:flex-none h-12 px-5 rounded-xl rf-btn-primary text-sm font-medium flex items-center justify-center gap-1.5 rf-press cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {busyAction === 'budget' && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{busyAction === 'budget' ? 'Saving...' : 'Save'}</span>
              </button>
              {(monthlyBudget > 0 || budgetInput.trim().length > 0) && (
                <button
                  type="button"
                  onClick={handleClearBudget}
                  disabled={budgetLoading || isBusy}
                  className="h-12 px-4 rounded-xl rf-btn-secondary text-sm font-medium rf-press cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {budgetError && (
            <p role="alert" className="text-xs font-medium text-[var(--rf-danger-text)] mt-2">
              {budgetError}
            </p>
          )}
        </form>
      </section>

      {/* Install App (shown when installable or on iOS outside standalone) */}
      <PWAInstallButton variant="settings" />

      {/* Appearance */}
      <section className="rf-card p-4 sm:p-6 animate-card-in stagger-3">
        <h2 className="text-base font-semibold text-[var(--rf-text)]">
          Appearance
        </h2>
        <p className="text-xs text-[var(--rf-muted)] mt-1 mb-4">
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
                className={`h-12 rounded-xl flex items-center justify-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-medium rf-press cursor-pointer ${
                  active
                    ? 'rf-btn-primary'
                    : 'rf-btn-secondary text-[var(--rf-muted)] hover:text-[var(--rf-text)]'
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
      <section className="rf-card overflow-hidden animate-card-in stagger-4">
        <div className="p-4 sm:p-6 pb-3 sm:pb-4">
          <h2 className="text-base font-semibold text-[var(--rf-text)]">
            Backup & restore
          </h2>
          <p className="text-xs text-[var(--rf-muted)] mt-1">
            Expenses sync securely to your Google account in Cloud Firestore. Export or import a CSV anytime to back up your expenses.
          </p>
        </div>

        <div className="divide-y divide-[var(--rf-border)]">
          <button
            type="button"
            onClick={handleExport}
            disabled={isBusy || (!statsLoading && totalCount === 0)}
            className="w-full px-4 sm:px-6 py-4 min-h-[64px] flex items-center gap-3.5 text-left hover:bg-[var(--rf-raised)]/65 disabled:opacity-60 disabled:cursor-not-allowed rf-press cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-[var(--rf-primary-soft)] text-[var(--rf-primary-text)] flex items-center justify-center shrink-0">
              {busyAction === 'export' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Download className="w-5 h-5" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[var(--rf-text)]">
                {busyAction === 'export' ? 'Preparing CSV backup...' : 'Export to CSV'}
              </p>
              <p className="text-xs text-[var(--rf-muted)] truncate mt-0.5">
                {statsLoading
                  ? 'Checking saved expenses...'
                  : totalCount > 0
                  ? `Download all ${totalCount} ${totalCount === 1 ? 'expense' : 'expenses'} as CSV`
                  : 'Add expenses first to export a backup'}
              </p>
            </div>
            <ChevronRight className="w-5 h-5 text-[var(--rf-muted)] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isBusy}
            className="w-full px-4 sm:px-6 py-4 min-h-[64px] flex items-center gap-3.5 text-left hover:bg-[var(--rf-raised)]/65 disabled:opacity-60 rf-press cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-[var(--rf-success-soft)] text-[var(--rf-success-text)] flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[var(--rf-text)]">
                Import from CSV
              </p>
              <p className="text-xs text-[var(--rf-muted)] truncate mt-0.5">
                Restore a CSV backup directly into your cloud account
              </p>
            </div>
            <ChevronRight className="w-5 h-5 text-[var(--rf-muted)] shrink-0" />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileSelected}
            className="hidden"
          />

          <div className="px-4 sm:px-6 py-3.5 bg-[var(--rf-raised)]/40 space-y-2">
            <p className="text-xs leading-relaxed text-[var(--rf-muted)]">
              Not sure about the format? Download the sample, fill it in, and import it.
            </p>
            <button
              type="button"
              onClick={handleDownloadSampleCSV}
              disabled={isBusy}
              className="h-8 px-3 rounded-lg bg-[var(--rf-surface)] border border-[var(--rf-border)] hover:bg-[var(--rf-primary-soft)] text-xs font-medium text-[var(--rf-primary-text)] inline-flex items-center gap-1.5 rf-press cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download sample CSV</span>
            </button>
          </div>
        </div>
      </section>

      {/* Your Expenses Summary (server-side aggregation) */}
      <section className="rf-card overflow-hidden animate-card-in stagger-5">
        <div className="p-4 sm:p-6 pb-3 sm:pb-4">
          <h2 className="text-base font-semibold text-[var(--rf-text)]">
            Your expenses
          </h2>
          {statsLoading ? (
            <p className="text-xs text-[var(--rf-muted)] mt-1.5 flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--rf-primary)]" />
              <span>Loading totals...</span>
            </p>
          ) : statsError ? (
            <p className="text-xs text-[var(--rf-danger-text)] mt-1.5 font-medium">
              {statsError}
            </p>
          ) : (
            <p className="text-xs text-[var(--rf-muted)] mt-1.5 tabular-nums">
              {totalCount} saved {totalCount === 1 ? 'expense' : 'expenses'} · Total {formatINR(totalAmount)}
            </p>
          )}
        </div>

        <div className="border-t border-[var(--rf-border)]">
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            disabled={statsLoading || totalCount === 0 || isBusy}
            className="w-full px-4 sm:px-6 py-4 min-h-[60px] flex items-center gap-3.5 text-left hover:bg-[var(--rf-danger-soft)] disabled:opacity-50 disabled:cursor-not-allowed rf-press cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-[var(--rf-danger-soft)] text-[var(--rf-danger-text)] flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[var(--rf-danger-text)]">
                Clear all expenses
              </p>
              <p className="text-xs text-[var(--rf-muted)] mt-0.5">
                Permanently delete all saved records from your account
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* Privacy & Account Info Links */}
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-1 text-xs animate-card-in stagger-6">
        <a
          href="/privacy"
          className="font-medium text-[var(--rf-primary-text)] hover:underline py-1"
        >
          Privacy Policy
        </a>
        <a
          href="/delete-account"
          className="font-medium text-[var(--rf-primary-text)] hover:underline py-1"
        >
          Delete account info
        </a>
      </div>

      {/* Danger Zone (calm danger surface) */}
      <section className="rounded-[20px] dark:rounded-[24px] bg-[var(--rf-danger-soft)] p-5 sm:p-6 border border-[var(--rf-danger-border)] animate-card-in stagger-7">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-full bg-[var(--rf-surface)] border border-[var(--rf-danger-border)] text-[var(--rf-danger-text)] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-[var(--rf-danger-text)]">
              Danger zone
            </h2>
            <p className="text-xs text-[var(--rf-text)]/80 mt-1 leading-relaxed">
              Permanently delete your RupeeFlow account, all saved expenses, and your monthly budget. This cannot be undone.
            </p>
            <button
              type="button"
              onClick={openDeleteModal}
              disabled={isBusy}
              className="mt-4 h-11 px-5 rounded-full rf-btn-danger text-sm font-medium inline-flex items-center justify-center gap-2 rf-press cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete my account</span>
            </button>
          </div>
        </div>
      </section>

      {/* Delete Account Confirmation Dialog */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 animate-backdrop-in"
          onClick={() => busyAction !== 'delete' && setDeleteModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Delete my account"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[20px] dark:rounded-[24px] bg-[var(--rf-surface)] border border-[var(--rf-card-border)] p-6 shadow-2xl animate-modal-fade"
          >
            <div className="flex items-center gap-2.5 text-[var(--rf-danger-text)]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="text-lg font-semibold text-[var(--rf-text)]">
                Delete your account permanently?
              </h3>
            </div>

            <p className="text-sm text-[var(--rf-muted)] mt-3 leading-relaxed">
              This will immediately and permanently delete:
            </p>
            <ul className="mt-2 space-y-1 text-sm text-[var(--rf-text)] list-disc pl-5">
              <li>All saved expenses ({statsLoading ? '...' : totalCount})</li>
              <li>Your monthly budget setting</li>
              <li>Your RupeeFlow profile and Google sign-in account</li>
            </ul>

            <div className="mt-4 rounded-xl bg-[var(--rf-raised)]/65 border border-[var(--rf-border)] p-3 flex items-center justify-between gap-3">
              <p className="text-xs text-[var(--rf-muted)]">
                Want to keep a backup copy?
              </p>
              <button
                type="button"
                onClick={handleExport}
                disabled={isBusy || statsLoading || totalCount === 0}
                className="h-9 px-3 rounded-lg bg-[var(--rf-surface)] border border-[var(--rf-border)] hover:bg-[var(--rf-primary-soft)] text-xs font-medium text-[var(--rf-primary-text)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rf-press cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busyAction === 'export' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Export CSV first</span>
              </button>
            </div>

            <div className="mt-4">
              <label
                htmlFor="delete-confirm-input"
                className="block text-xs font-medium text-[var(--rf-text)]"
              >
                Type <span className="font-mono text-[var(--rf-danger-text)]">DELETE</span> to confirm
              </label>
              <input
                id="delete-confirm-input"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={deleteConfirmText}
                onChange={(e) => {
                  setDeleteConfirmText(e.target.value);
                  if (deleteError) setDeleteError('');
                }}
                disabled={busyAction === 'delete'}
                placeholder="DELETE"
                className="rf-input mt-1.5 w-full px-3.5 text-sm font-mono font-medium disabled:opacity-60"
              />
            </div>

            {deleteStatus && busyAction === 'delete' && (
              <p className="mt-3 text-xs font-medium text-[var(--rf-muted)] flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--rf-danger-text)] shrink-0" />
                <span>{deleteStatus}</span>
              </p>
            )}

            {deleteError && (
              <p
                role="alert"
                className="mt-3 rounded-xl bg-[var(--rf-danger-soft)] border border-[var(--rf-danger-border)] px-3 py-2 text-xs font-medium text-[var(--rf-danger-text)]"
              >
                {deleteError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 mt-6">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                disabled={busyAction === 'delete'}
                className="h-11 px-4 rounded-xl rf-btn-secondary text-sm font-medium rf-press cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAccount}
                disabled={deleteConfirmText !== 'DELETE' || isBusy}
                className="h-11 px-5 rounded-xl rf-btn-danger text-sm font-medium rf-press cursor-pointer flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busyAction === 'delete' && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{busyAction === 'delete' ? 'Deleting...' : 'Delete permanently'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline Confirm Clear Dialog */}
      {confirmClear && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 animate-backdrop-in"
          onClick={() => !isBusy && setConfirmClear(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Clear all expenses"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[20px] dark:rounded-[24px] bg-[var(--rf-surface)] border border-[var(--rf-card-border)] p-6 shadow-2xl animate-modal-fade"
          >
            <h3 className="text-lg font-semibold text-[var(--rf-text)]">
              Clear all expenses?
            </h3>
            <p className="text-sm text-[var(--rf-muted)] mt-2 leading-relaxed">
              This will delete all {totalCount} saved expenses from your account. Export to CSV first if you want a backup.
            </p>
            <div className="flex items-center justify-end gap-2 mt-6">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                disabled={isBusy}
                className="h-11 px-4 rounded-xl rf-btn-secondary text-sm font-medium rf-press cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClear}
                disabled={isBusy}
                className="h-11 px-5 rounded-xl rf-btn-danger text-sm font-medium rf-press cursor-pointer flex items-center gap-2 disabled:opacity-70"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 animate-backdrop-in"
          onClick={() => !isBusy && setPendingImport(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Import CSV expenses"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[20px] dark:rounded-[24px] bg-[var(--rf-surface)] border border-[var(--rf-card-border)] p-6 shadow-2xl animate-modal-fade"
          >
            <h3 className="text-lg font-semibold text-[var(--rf-text)]">
              Import {pendingImport.expenses.length} expenses
            </h3>
            <p className="text-sm text-[var(--rf-muted)] mt-2 leading-relaxed">
              From <span className="font-medium text-[var(--rf-text)]">{pendingImport.fileName}</span>.
              {pendingImport.skipped > 0
                ? ` ${pendingImport.skipped} invalid row${pendingImport.skipped === 1 ? '' : 's'} will be skipped.`
                : ''}
            </p>
            <div className="flex flex-col gap-2 mt-6">
              <button
                type="button"
                onClick={() => handleConfirmImport('merge')}
                disabled={isBusy}
                className="w-full h-12 rounded-xl text-sm font-medium rf-btn-primary rf-press cursor-pointer flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {busyAction === 'import' && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{busyAction === 'import' ? 'Importing...' : 'Add to existing expenses'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleConfirmImport('replace')}
                disabled={isBusy}
                className="w-full h-11 rounded-xl rf-btn-secondary text-sm font-medium rf-press cursor-pointer disabled:opacity-50"
              >
                Replace existing expenses
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                disabled={isBusy}
                className="w-full h-10 rounded-xl text-sm font-medium text-[var(--rf-muted)] hover:bg-[var(--rf-raised)] rf-press cursor-pointer disabled:opacity-50"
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
