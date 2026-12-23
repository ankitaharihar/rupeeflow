/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  CATEGORIES,
  CATEGORY_META,
  type Expense,
  type ExpenseCategory,
  type PeriodTab,
  type ThemeMode,
} from './types/expense';
import { loadThemeMode, saveThemeMode } from './data/storage';
import { auth, getUserFriendlyFirestoreError } from './firebase';
import {
  addExpense,
  batchClearExpenses,
  batchImportExpenses,
  deleteExpense,
  fetchMoreExpensesInRange,
  getTotalSpentInRange,
  hasAnyExpense,
  restoreExpense,
  subscribeExpensesInRange,
  updateExpense,
  type ExpenseCursor,
} from './services/expenses';
import { updateMonthlyBudget, upsertUserProfile } from './services/userProfile';
import {
  addDays,
  formatDayGroupLabel,
  getDayShortName,
  getElapsedDaysForAverage,
  getMonthShortName,
  getPeriodRange,
  getTodayISO,
  toISODate,
} from './utils/dates';
import { formatINR } from './utils/format';
import { ExpenseBarChart, type ChartDatum } from './components/ExpenseBarChart';
import { CategoryBreakdown, type CategoryTotal } from './components/CategoryBreakdown';
import { SwipeableExpenseRow } from './components/SwipeableExpenseRow';
import { ExpenseFormSheet } from './components/ExpenseFormSheet';
import { SettingsScreen } from './components/SettingsScreen';
import { SignInScreen } from './components/SignInScreen';
import { Snackbar } from './components/Snackbar';
import { KotlinCodeModal } from './components/KotlinCodeModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const PERIOD_TABS: PeriodTab[] = ['Today', 'Week', 'Month', 'Year'];

interface SnackbarState {
  id: number;
  message: string;
  actionLabel?: string;
  undoExpense?: Expense;
  variant?: 'default' | 'warning';
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const [view, setView] = useState<'reports' | 'settings'>('reports');
  const [period, setPeriod] = useState<PeriodTab>('Month');
  const [offset, setOffset] = useState<number>(0);
  const [selectedCategory, setSelectedCategory] = useState<ExpenseCategory | null>(null);

  // User monthly budget (stored on users/{uid}.monthlyBudget; 0 means unset)
  const [monthlyBudget, setMonthlyBudget] = useState<number>(0);
  const [budgetLoading, setBudgetLoading] = useState<boolean>(true);

  // Period-scoped Firestore state (page 1 live + cursor-paginated older pages)
  const [liveExpenses, setLiveExpenses] = useState<Expense[]>([]);
  const [extraExpenses, setExtraExpenses] = useState<Expense[]>([]);
  const [hasMoreExpenses, setHasMoreExpenses] = useState(false);
  const [lastDoc, setLastDoc] = useState<ExpenseCursor>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [accountHasExpenses, setAccountHasExpenses] = useState<boolean | null>(null);
  const [loadingExpenses, setLoadingExpenses] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode());
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [pendingSharedSms, setPendingSharedSms] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const sharedText = [params.get('text'), params.get('title'), params.get('url')]
      .filter((v): v is string => Boolean(v && v.trim()))
      .join(' ')
      .trim();
    if (params.get('share') === 'sms' || sharedText) {
      window.history.replaceState({}, '', window.location.pathname);
      return sharedText || null;
    }
    return null;
  });
  const [showAndroidCode, setShowAndroidCode] = useState(false);

  const [snackbar, setSnackbar] = useState<SnackbarState | null>(null);
  const snackbarTimerRef = useRef<number | null>(null);
  const syncedProfileUidRef = useRef<string | null>(null);

  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemDark);

  // Period ranges (also define the exact Firestore query window)
  const range = useMemo(() => getPeriodRange(period, offset), [period, offset]);
  const prevRange = useMemo(() => getPeriodRange(period, offset - 1), [period, offset]);
  const queryStartISO = prevRange.startISO;
  const queryEndISO = range.endISO;

  // Merge live page 1 with any cursor-paginated older pages (live wins by id)
  const expenses = useMemo(() => {
    if (extraExpenses.length === 0) return liveExpenses;
    const map = new Map<string, Expense>();
    for (const item of extraExpenses) map.set(item.id, item);
    for (const item of liveExpenses) map.set(item.id, item);
    return Array.from(map.values());
  }, [liveExpenses, extraExpenses]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    saveThemeMode(themeMode);
  }, [isDark, themeMode]);

  useEffect(() => {
    return () => {
      if (snackbarTimerRef.current) window.clearTimeout(snackbarTimerRef.current);
    };
  }, []);

  // Auth readiness gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        syncedProfileUidRef.current = null;
        setMonthlyBudget(0);
        setBudgetLoading(false);
        setLiveExpenses([]);
        setExtraExpenses([]);
        setHasMoreExpenses(false);
        setLastDoc(null);
        setAccountHasExpenses(null);
        setLoadingExpenses(false);
        setLoadError('');
        setSelectedCategory(null);
        setSheetOpen(false);
        setEditingExpense(null);
        setView('reports');
        setSnackbar(null);
        return;
      }

      if (syncedProfileUidRef.current !== nextUser.uid) {
        const activeUid = nextUser.uid;
        syncedProfileUidRef.current = activeUid;
        setBudgetLoading(true);
        void upsertUserProfile(nextUser)
          .then(({ monthlyBudget: savedBudget }) => {
            if (syncedProfileUidRef.current === activeUid) {
              setMonthlyBudget(savedBudget);
              setBudgetLoading(false);
            }
          })
          .catch(() => {
            if (syncedProfileUidRef.current === activeUid) {
              syncedProfileUidRef.current = null;
              setBudgetLoading(false);
            }
          });
      }
    });
    return unsubscribe;
  }, []);

  // Period-scoped live Firestore listener (reads only current + previous period)
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    let cancelled = false;
    setLoadingExpenses(true);
    setLoadError('');
    setExtraExpenses([]);
    setHasMoreExpenses(false);
    setLastDoc(null);

    const unsubscribe = subscribeExpensesInRange(
      uid,
      queryStartISO,
      queryEndISO,
      (page) => {
        if (cancelled) return;
        setLiveExpenses(page.expenses);
        setHasMoreExpenses(page.hasMore);
        setLastDoc(page.lastDoc);
        setLoadingExpenses(false);
        setLoadError('');

        if (page.expenses.length > 0) {
          setAccountHasExpenses(true);
        } else {
          // Single 1-doc read to distinguish a brand-new account from an empty period
          void hasAnyExpense(uid)
            .then((exists) => {
              if (!cancelled) setAccountHasExpenses(exists);
            })
            .catch(() => {
              if (!cancelled) setAccountHasExpenses(false);
            });
        }
      },
      (error) => {
        if (cancelled) return;
        setLoadingExpenses(false);
        setLoadError(
          getUserFriendlyFirestoreError(
            error,
            'Could not load your expenses. Please check your connection and try again.'
          )
        );
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [authReady, uid, queryStartISO, queryEndISO, retryKey]);

  // Auto-open Add Expense SMS parser when text arrives via PWA share_target
  useEffect(() => {
    if (!authReady || !uid || loadingExpenses || !pendingSharedSms) return;
    setEditingExpense(null);
    setView('reports');
    setSheetOpen(true);
  }, [authReady, uid, loadingExpenses, pendingSharedSms]);

  const showSnackbar = (
    message: string,
    undoExpense?: Expense,
    variant: 'default' | 'warning' = 'default'
  ) => {
    if (snackbarTimerRef.current) window.clearTimeout(snackbarTimerRef.current);
    const id = Date.now();
    setSnackbar({
      id,
      message,
      actionLabel: undoExpense ? 'UNDO' : undefined,
      undoExpense,
      variant,
    });
    snackbarTimerRef.current = window.setTimeout(() => {
      setSnackbar((curr) => (curr?.id === id ? null : curr));
    }, undoExpense || variant === 'warning' ? 5500 : 3200);
  };

  const dismissSnackbar = () => {
    if (snackbarTimerRef.current) window.clearTimeout(snackbarTimerRef.current);
    setSnackbar(null);
  };

  const openAddExpense = () => {
    setEditingExpense(null);
    setSheetOpen(true);
  };

  const handleLoadMore = async () => {
    if (!uid || !lastDoc || loadingMore) return;
    setLoadingMore(true);
    try {
      const nextPage = await fetchMoreExpensesInRange(uid, queryStartISO, queryEndISO, lastDoc);
      setExtraExpenses((prev) => {
        const map = new Map<string, Expense>();
        for (const item of prev) map.set(item.id, item);
        for (const item of nextPage.expenses) map.set(item.id, item);
        return Array.from(map.values());
      });
      setHasMoreExpenses(nextPage.hasMore);
      setLastDoc(nextPage.lastDoc);
    } catch (err) {
      showSnackbar(
        getUserFriendlyFirestoreError(err, 'Could not load more expenses. Please try again.')
      );
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSaveBudget = async (amount: number) => {
    if (!uid) throw new Error('Please sign in to save your monthly budget.');
    const saved = await updateMonthlyBudget(uid, amount);
    setMonthlyBudget(saved);
    showSnackbar(
      saved > 0 ? `Monthly budget set to ${formatINR(saved)}` : 'Monthly budget cleared'
    );
  };

  const handleSaveExpense = async (data: {
    id?: string;
    amount: number;
    category: ExpenseCategory;
    note: string;
    date: string;
  }) => {
    if (!uid) throw new Error('Please sign in to save expenses.');

    const currentMonthRange = getPeriodRange('Month', 0);
    const inCurrentMonth =
      data.date >= currentMonthRange.startISO && data.date <= currentMonthRange.endISO;
    const hasExactCurrentMonthTotal =
      period === 'Month' && offset === 0 && !hasMoreExpenses;

    const showOverBudgetWarning = (monthTotal: number) => {
      const overBy = Math.round((monthTotal - monthlyBudget) * 100) / 100;
      if (overBy > 0) {
        showSnackbar(
          `Heads up: this puts you ${formatINR(overBy)} over your monthly budget.`,
          undefined,
          'warning'
        );
      }
    };

    if (data.id) {
      const existing = expenses.find((item) => item.id === data.id);
      if (
        existing &&
        existing.amount === data.amount &&
        existing.category === data.category &&
        existing.note === data.note &&
        existing.date === data.date
      ) {
        return;
      }
      const oldAmountInCurrentMonth =
        existing &&
        existing.date >= currentMonthRange.startISO &&
        existing.date <= currentMonthRange.endISO
          ? existing.amount
          : 0;
      const newAmountInCurrentMonth = inCurrentMonth ? data.amount : 0;
      const increasedCurrentMonth = newAmountInCurrentMonth > oldAmountInCurrentMonth;

      await updateExpense(uid, data.id, {
        amount: data.amount,
        category: data.category,
        note: data.note,
        date: data.date,
      });
      // Keep any cursor-paginated older copy in sync locally
      setExtraExpenses((prev) =>
        prev.map((item) =>
          item.id === data.id
            ? { ...item, amount: data.amount, category: data.category, note: data.note, date: data.date }
            : item
        )
      );
      if (monthlyBudget > 0 && inCurrentMonth && increasedCurrentMonth) {
        if (hasExactCurrentMonthTotal) {
          const projected = totalAmount - oldAmountInCurrentMonth + newAmountInCurrentMonth;
          if (projected > monthlyBudget) {
            showOverBudgetWarning(projected);
          } else {
            showSnackbar('Expense updated');
          }
        } else {
          showSnackbar('Expense updated');
          void getTotalSpentInRange(uid, currentMonthRange.startISO, currentMonthRange.endISO)
            .then((monthTotal) => {
              if (monthTotal > monthlyBudget) showOverBudgetWarning(monthTotal);
            })
            .catch(() => {});
        }
      } else {
        showSnackbar('Expense updated');
      }
    } else {
      await addExpense(uid, {
        amount: data.amount,
        category: data.category,
        note: data.note,
        date: data.date,
      });
      setAccountHasExpenses(true);
      if (monthlyBudget > 0 && inCurrentMonth) {
        if (hasExactCurrentMonthTotal) {
          const projected = totalAmount + data.amount;
          if (projected > monthlyBudget) {
            showOverBudgetWarning(projected);
          } else {
            showSnackbar(`Added ${formatINR(data.amount)} to ${data.category}`);
          }
        } else {
          showSnackbar(`Added ${formatINR(data.amount)} to ${data.category}`);
          void getTotalSpentInRange(uid, currentMonthRange.startISO, currentMonthRange.endISO)
            .then((monthTotal) => {
              if (monthTotal > monthlyBudget) showOverBudgetWarning(monthTotal);
            })
            .catch(() => {});
        }
      } else {
        showSnackbar(`Added ${formatINR(data.amount)} to ${data.category}`);
      }
    }
  };

  const handleDeleteExpense = async (target: Expense) => {
    if (!uid) return;
    try {
      await deleteExpense(uid, target.id);
      setExtraExpenses((prev) => prev.filter((item) => item.id !== target.id));
      showSnackbar('Expense deleted', target);
    } catch (err) {
      showSnackbar(
        getUserFriendlyFirestoreError(err, 'Could not delete expense. Please try again.')
      );
      throw err;
    }
  };

  const handleUndoDelete = async () => {
    if (!uid || !snackbar?.undoExpense) return;
    const restored = snackbar.undoExpense;
    dismissSnackbar();
    try {
      await restoreExpense(uid, restored);
      setAccountHasExpenses(true);
      showSnackbar('Expense restored');
    } catch (err) {
      showSnackbar(
        getUserFriendlyFirestoreError(err, 'Could not restore expense. Please try again.')
      );
    }
  };

  const handleImportExpenses = async (
    imported: Expense[],
    mode: 'merge' | 'replace',
    skipped: number
  ) => {
    if (!uid) throw new Error('Please sign in to import expenses.');
    const { addedCount } = await batchImportExpenses(uid, imported, mode);
    if (addedCount > 0) setAccountHasExpenses(true);
    else if (mode === 'replace') setAccountHasExpenses(false);
    setExtraExpenses([]);
    const suffix = skipped > 0 ? ` (${skipped} skipped)` : '';
    showSnackbar(`Imported ${addedCount} ${addedCount === 1 ? 'expense' : 'expenses'}${suffix}`);
    setView('reports');
  };

  const handleClearAll = async () => {
    if (!uid) throw new Error('Please sign in to clear expenses.');
    await batchClearExpenses(uid);
    setExtraExpenses([]);
    setHasMoreExpenses(false);
    setLastDoc(null);
    setAccountHasExpenses(false);
    setSelectedCategory(null);
    showSnackbar('All expenses cleared');
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const currentExpenses = useMemo(
    () => expenses.filter((e) => e.date >= range.startISO && e.date <= range.endISO),
    [expenses, range]
  );

  const prevExpenses = useMemo(
    () => expenses.filter((e) => e.date >= prevRange.startISO && e.date <= prevRange.endISO),
    [expenses, prevRange]
  );

  const totalAmount = useMemo(
    () => currentExpenses.reduce((sum, e) => sum + e.amount, 0),
    [currentExpenses]
  );

  const prevTotalAmount = useMemo(
    () => prevExpenses.reduce((sum, e) => sum + e.amount, 0),
    [prevExpenses]
  );

  const elapsedDays = getElapsedDaysForAverage(range, period, offset);
  const dailyAverage = elapsedDays > 0 ? totalAmount / elapsedDays : 0;

  const percentChange =
    prevTotalAmount > 0 ? ((totalAmount - prevTotalAmount) / prevTotalAmount) * 100 : null;

  // Category breakdown sorted descending
  const categoryBreakdown = useMemo<CategoryTotal[]>(() => {
    const map = new Map<ExpenseCategory, { amount: number; count: number }>();
    for (const e of currentExpenses) {
      const curr = map.get(e.category) ?? { amount: 0, count: 0 };
      map.set(e.category, { amount: curr.amount + e.amount, count: curr.count + 1 });
    }
    return CATEGORIES.map((cat) => {
      const entry = map.get(cat);
      if (!entry || entry.amount <= 0) return null;
      return {
        category: cat,
        amount: entry.amount,
        count: entry.count,
        percent: totalAmount > 0 ? (entry.amount / totalAmount) * 100 : 0,
      };
    })
      .filter((x): x is CategoryTotal => x !== null)
      .sort((a, b) => b.amount - a.amount);
  }, [currentExpenses, totalAmount]);

  // Bar chart series
  const chartData = useMemo<ChartDatum[]>(() => {
    const todayISO = getTodayISO();
    if (period === 'Today') {
      return categoryBreakdown.map((item) => ({
        key: item.category,
        label: item.category.slice(0, 4),
        fullLabel: item.category,
        value: item.amount,
        color: isDark ? CATEGORY_META[item.category].darkColor : CATEGORY_META[item.category].color,
      }));
    }

    if (period === 'Week') {
      return Array.from({ length: 7 }, (_, i) => {
        const dt = addDays(range.start, i);
        const iso = toISODate(dt);
        const sum = currentExpenses
          .filter((e) => e.date === iso)
          .reduce((s, e) => s + e.amount, 0);
        return {
          key: iso,
          label: getDayShortName(dt),
          fullLabel: `${getDayShortName(dt)} ${dt.getDate()} ${getMonthShortName(dt.getMonth())}`,
          value: sum,
          isCurrent: iso === todayISO,
        };
      });
    }

    if (period === 'Month') {
      const totals = new Map<string, number>();
      for (const e of currentExpenses) {
        totals.set(e.date, (totals.get(e.date) ?? 0) + e.amount);
      }
      return Array.from({ length: range.daysInRange }, (_, i) => {
        const dt = new Date(range.start.getFullYear(), range.start.getMonth(), i + 1);
        const iso = toISODate(dt);
        return {
          key: iso,
          label: String(i + 1),
          fullLabel: `${i + 1} ${getMonthShortName(dt.getMonth())}`,
          value: totals.get(iso) ?? 0,
          isCurrent: iso === todayISO,
        };
      });
    }

    // Year (12 months)
    const monthTotals = new Array<number>(12).fill(0);
    for (const e of currentExpenses) {
      const monthIdx = Number(e.date.split('-')[1]) - 1;
      if (monthIdx >= 0 && monthIdx < 12) monthTotals[monthIdx] += e.amount;
    }
    const now = new Date();
    return monthTotals.map((sum, idx) => ({
      key: `${range.start.getFullYear()}-${idx}`,
      label: getMonthShortName(idx),
      fullLabel: `${getMonthShortName(idx)} ${range.start.getFullYear()}`,
      value: sum,
      isCurrent: range.start.getFullYear() === now.getFullYear() && idx === now.getMonth(),
    }));
  }, [period, range, currentExpenses, categoryBreakdown, isDark]);

  // Grouped expense list (optionally filtered by tapped category)
  const groupedExpenses = useMemo(() => {
    const filtered = selectedCategory
      ? currentExpenses.filter((e) => e.category === selectedCategory)
      : currentExpenses;

    const map = new Map<string, Expense[]>();
    for (const e of filtered) {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }

    return Array.from(map.entries())
      .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
      .map(([date, items]) => {
        const sortedItems = [...items].sort((a, b) => b.createdAt - a.createdAt);
        const dayTotal = sortedItems.reduce((sum, item) => sum + item.amount, 0);
        return { date, items: sortedItems, dayTotal };
      });
  }, [currentExpenses, selectedCategory]);

  const toggleQuickTheme = () => {
    setThemeMode(isDark ? 'light' : 'dark');
  };

  // Loading auth state
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] dark:bg-[#0B1120] flex flex-col items-center justify-center gap-3 px-6">
        <div className="w-14 h-14 rounded-2xl bg-[#153E75] text-white flex items-center justify-center text-2xl font-bold shadow-md select-none">
          ₹
        </div>
        <div className="flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-[#153E75] dark:text-blue-300" />
          <span>Loading RupeeFlow...</span>
        </div>
      </div>
    );
  }

  // Sign-in gate before opening app
  if (!user) {
    return <SignInScreen isDark={isDark} onToggleTheme={toggleQuickTheme} />;
  }

  const showFirstTimeEmptyState =
    expenses.length === 0 && accountHasExpenses === false && offset === 0;

  return (
    <div className="min-h-screen bg-[#F4F6FA] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Material Design 3 Deep Blue Top App Bar */}
      <header className="sticky top-0 z-30 bg-[#153E75] dark:bg-[#0F2C56] text-white shadow-md pt-[env(safe-area-inset-top)]">
        <OfflineIndicator />
        <div className="max-w-6xl mx-auto px-2 sm:px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 min-w-0">
            {view === 'settings' && (
              <button
                type="button"
                onClick={() => setView('reports')}
                aria-label="Back to reports"
                className="w-11 h-11 flex items-center justify-center rounded-full hover:bg-white/10 active:bg-white/20 transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <h1 className="text-lg font-bold tracking-tight pl-2 whitespace-nowrap truncate">
              {view === 'settings' ? 'Settings' : 'RupeeFlow'}
            </h1>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {view === 'reports' && <PWAInstallButton variant="compact" />}
            <button
              type="button"
              onClick={toggleQuickTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-11 h-11 flex items-center justify-center rounded-full hover:bg-white/10 active:bg-white/20 transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            {view === 'reports' && (
              <button
                type="button"
                onClick={() => setView('settings')}
                aria-label="Open settings"
                className="w-11 h-11 flex items-center justify-center rounded-full hover:bg-white/10 active:bg-white/20 transition-colors cursor-pointer"
              >
                <Settings className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Period Tabs: Today, Week, Month, Year */}
        {view === 'reports' && (
          <nav
            aria-label="Report period"
            className="max-w-6xl mx-auto grid grid-cols-4 px-2 sm:px-4"
          >
            {PERIOD_TABS.map((tab) => {
              const active = period === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setPeriod(tab);
                    setOffset(0);
                    setSelectedCategory(null);
                  }}
                  className={`relative h-11 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active ? 'text-white' : 'text-blue-200/80 hover:text-white'
                  }`}
                >
                  {tab}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-1/4 right-1/4 h-[3px] rounded-t-full bg-white"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      {/* Main Content */}
      {view === 'settings' ? (
        <SettingsScreen
          userId={user.uid}
          userEmail={user.email}
          monthlyBudget={monthlyBudget}
          budgetLoading={budgetLoading}
          onSaveBudget={handleSaveBudget}
          themeMode={themeMode}
          onChangeTheme={setThemeMode}
          onSignOut={handleSignOut}
          onImportExpenses={handleImportExpenses}
          onClearAll={handleClearAll}
          onNotify={(msg) => showSnackbar(msg)}
          onOpenAndroidCode={() => setShowAndroidCode(true)}
        />
      ) : loadingExpenses ? (
        <main className="max-w-lg mx-auto px-5 pt-12 pb-24">
          <div className="rounded-3xl bg-white dark:bg-[#151D30] px-6 py-12 text-center shadow-sm border border-slate-200/70 dark:border-slate-800 flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-[#153E75] dark:text-blue-300" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              Loading your expenses...
            </p>
          </div>
        </main>
      ) : loadError ? (
        <main className="max-w-lg mx-auto px-5 pt-10 pb-24">
          <section
            role="alert"
            className="rounded-3xl bg-white dark:bg-[#151D30] px-6 py-10 text-center shadow-sm border border-red-200/80 dark:border-red-900/60"
          >
            <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center">
              <AlertCircle className="w-7 h-7" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">
              Could not load expenses
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300 max-w-sm mx-auto break-words">
              {loadError}
            </p>
            <button
              type="button"
              onClick={() => setRetryKey((k) => k + 1)}
              className="mt-6 h-11 px-6 rounded-full bg-[#153E75] hover:bg-[#10305B] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Try again</span>
            </button>
          </section>
        </main>
      ) : showFirstTimeEmptyState ? (
        <main className="max-w-lg mx-auto px-5 pt-10 pb-[max(7rem,calc(env(safe-area-inset-bottom)+5rem))]">
          <section className="rounded-3xl bg-white dark:bg-[#151D30] px-6 py-10 text-center shadow-sm border border-slate-200/70 dark:border-slate-800">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#E8F0FE] dark:bg-blue-950/60 text-[#153E75] dark:text-blue-300 flex items-center justify-center text-3xl font-bold select-none">
              ₹
            </div>
            <h2 className="mt-5 text-xl font-bold text-slate-900 dark:text-white">
              No expenses yet
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300 max-w-xs mx-auto">
              Start tracking your daily spending in Indian Rupees. Your expenses sync securely to your Google account.
            </p>
            <div className="mt-6 flex flex-col gap-2.5 items-center">
              <button
                type="button"
                onClick={openAddExpense}
                className="relative z-10 w-full max-w-[260px] h-12 rounded-full bg-[#C2185B] hover:bg-[#AD1457] active:scale-[0.98] text-white text-sm font-semibold shadow-md shadow-[#C2185B]/25 flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Plus className="w-5 h-5" strokeWidth={2.4} />
                <span>Add your first expense</span>
              </button>
              <button
                type="button"
                onClick={() => setView('settings')}
                className="h-11 px-4 rounded-full text-sm font-medium text-[#153E75] dark:text-blue-300 hover:bg-[#E8F0FE]/70 dark:hover:bg-blue-950/40 transition-colors cursor-pointer"
              >
                Import CSV backup
              </button>
            </div>
          </section>
        </main>
      ) : (
        <main className="max-w-6xl mx-auto px-3.5 sm:px-6 pt-4 pb-[max(7rem,calc(env(safe-area-inset-bottom)+5rem))]">
          {/* Period Prev / Next Switcher */}
          <div className="flex items-center justify-between gap-2 mb-4 bg-white dark:bg-[#151D30] rounded-2xl px-1.5 py-1 shadow-sm border border-slate-200/70 dark:border-slate-800 max-w-md lg:max-w-none mx-auto">
            <button
              type="button"
              onClick={() => {
                setOffset((o) => o - 1);
                setSelectedCategory(null);
              }}
              aria-label="Previous period"
              className="w-11 h-11 flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[15px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                {range.label}
              </span>
              {offset !== 0 && (
                <button
                  type="button"
                  onClick={() => setOffset(0)}
                  className="text-xs font-semibold text-[#153E75] dark:text-blue-300 hover:underline px-1.5 py-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Current
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setOffset((o) => Math.min(0, o + 1));
                setSelectedCategory(null);
              }}
              disabled={offset >= 0}
              aria-label="Next period"
              className="w-11 h-11 flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {hasMoreExpenses && (
            <div className="mb-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <p className="text-xs text-amber-900 dark:text-amber-200">
                Showing latest {expenses.length} entries for this range. Load more for complete totals.
              </p>
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="text-xs font-semibold text-[#153E75] dark:text-blue-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {loadingMore ? 'Loading...' : 'Load more'}
              </button>
            </div>
          )}

          {/* Responsive 2-column layout on desktop, single-column mobile flow */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left column: Summary + Bar Chart + Where it went */}
            <div className="lg:col-span-7 space-y-5">
              {/* Total Summary Card */}
              <section
                aria-label="Spending summary"
                className="rounded-2xl bg-white dark:bg-[#151D30] p-6 shadow-sm border border-slate-200/70 dark:border-slate-800"
              >
                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  Total spent
                </p>
                <p className="text-4xl sm:text-[44px] leading-tight font-bold tracking-tight tabular-nums text-slate-900 dark:text-white mt-1">
                  {formatINR(totalAmount)}
                </p>

                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                  <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      {currentExpenses.length}
                    </strong>{' '}
                    {currentExpenses.length === 1 ? 'expense' : 'expenses'}
                  </span>

                  <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-700">
                    ·
                  </span>

                  <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                    Avg{' '}
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatINR(dailyAverage)}
                    </strong>{' '}
                    / day
                  </span>

                  <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-700">
                    ·
                  </span>

                  {percentChange === null ? (
                    <span className="text-slate-500 dark:text-slate-400">
                      No prior period data
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
                        percentChange > 0
                          ? 'text-red-600 dark:text-red-400'
                          : percentChange < 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {percentChange > 0 ? (
                        <TrendingUp className="w-4 h-4 shrink-0" />
                      ) : percentChange < 0 ? (
                        <TrendingDown className="w-4 h-4 shrink-0" />
                      ) : null}
                      <span>
                        {percentChange > 0 ? '+' : ''}
                        {Math.abs(percentChange) >= 100
                          ? Math.round(percentChange)
                          : percentChange.toFixed(1)}
                        % {range.previousLabel}
                      </span>
                    </span>
                  )}
                </div>
              </section>

              {/* Monthly Budget Progress Card (current month only, when budget is set) */}
              {period === 'Month' && offset === 0 && monthlyBudget > 0 && (() => {
                const rawPercent = (totalAmount / monthlyBudget) * 100;
                const displayPercent = Math.round(rawPercent);
                const isOver = totalAmount > monthlyBudget;
                const isNear = !isOver && rawPercent >= 80;
                const overBy = Math.round((totalAmount - monthlyBudget) * 100) / 100;
                const barWidth = Math.min(100, Math.max(0, rawPercent));
                const barClass = isOver
                  ? 'bg-red-600 dark:bg-red-500'
                  : isNear
                  ? 'bg-orange-500 dark:bg-orange-400'
                  : 'bg-emerald-500 dark:bg-emerald-400';
                const statusTextClass = isOver
                  ? 'text-red-700 dark:text-red-400'
                  : isNear
                  ? 'text-orange-700 dark:text-orange-400'
                  : 'text-emerald-700 dark:text-emerald-400';

                return (
                  <section
                    aria-label="Monthly budget progress"
                    className="rounded-2xl bg-white dark:bg-[#151D30] p-4 sm:p-5 shadow-sm border border-slate-200/70 dark:border-slate-800"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatINR(totalAmount)} of {formatINR(monthlyBudget)} used ({displayPercent}%)
                      </p>
                    </div>

                    <div
                      role="progressbar"
                      aria-label="Monthly budget used"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.min(100, Math.max(0, displayPercent))}
                      className="mt-3 h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barClass}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>

                    {isOver ? (
                      <p className={`mt-2.5 text-xs font-semibold tabular-nums ${statusTextClass}`}>
                        Over budget by {formatINR(overBy)}
                      </p>
                    ) : isNear ? (
                      <p className={`mt-2.5 text-xs font-semibold tabular-nums ${statusTextClass}`}>
                        You&apos;ve used {displayPercent}% of your monthly budget
                      </p>
                    ) : null}
                  </section>
                );
              })()}

              {/* Bar Chart */}
              <ExpenseBarChart period={period} data={chartData} isDark={isDark} />

              {/* Where it went */}
              <CategoryBreakdown
                items={categoryBreakdown}
                selectedCategory={selectedCategory}
                onSelectCategory={setSelectedCategory}
                isDark={isDark}
              />
            </div>

            {/* Right column: Expenses grouped by date */}
            <section
              aria-label="Expenses list"
              className="lg:col-span-5 space-y-3"
            >
              <div className="flex items-center justify-between px-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {selectedCategory ? `${selectedCategory} expenses` : 'Expenses'}
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Swipe left to delete
                </span>
              </div>

              {groupedExpenses.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#151D30] p-8 text-center shadow-sm border border-slate-200/70 dark:border-slate-800">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    {selectedCategory
                      ? `No ${selectedCategory} expenses in this period`
                      : 'No expenses in this period yet'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {selectedCategory
                      ? 'Tap Show all to see every category.'
                      : 'Tap the magenta + button to add an expense.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {groupedExpenses.map((group) => (
                    <div
                      key={group.date}
                      className="rounded-2xl bg-white dark:bg-[#151D30] shadow-sm border border-slate-200/70 dark:border-slate-800 overflow-hidden"
                    >
                      <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50/90 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {formatDayGroupLabel(group.date)}
                        </span>
                        <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                          {formatINR(group.dayTotal)}
                        </span>
                      </div>

                      <div>
                        {group.items.map((item, idx) => (
                          <SwipeableExpenseRow
                            key={item.id}
                            expense={item}
                            isDark={isDark}
                            isLast={idx === group.items.length - 1}
                            onEdit={(exp) => {
                              setEditingExpense(exp);
                              setSheetOpen(true);
                            }}
                            onDelete={(exp) => {
                              void handleDeleteExpense(exp).catch(() => {});
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  ))}

                  {hasMoreExpenses && (
                    <button
                      type="button"
                      onClick={handleLoadMore}
                      disabled={loadingMore}
                      className="w-full h-11 rounded-2xl bg-white dark:bg-[#151D30] border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-sm font-semibold text-[#153E75] dark:text-blue-300 flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>{loadingMore ? 'Loading more...' : 'Load more expenses'}</span>
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>
        </main>
      )}

      {/* Big Magenta "+" Floating Action Button */}
      {view === 'reports' && !loadingExpenses && !loadError && (
        <button
          type="button"
          onClick={openAddExpense}
          aria-label="Add expense"
          className="fixed bottom-[max(1.5rem,calc(env(safe-area-inset-bottom)+1rem))] right-5 sm:bottom-8 sm:right-8 z-40 w-[62px] h-[62px] rounded-[20px] bg-[#C2185B] hover:bg-[#AD1457] active:scale-95 text-white shadow-xl shadow-[#C2185B]/35 flex items-center justify-center transition-all cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-pink-400/50"
        >
          <Plus className="w-8 h-8" strokeWidth={2.4} />
        </button>
      )}

      {/* Add / Edit Expense Bottom Sheet */}
      <ExpenseFormSheet
        isOpen={sheetOpen}
        editingExpense={editingExpense}
        initialSharedSms={pendingSharedSms}
        onConsumeSharedSms={() => setPendingSharedSms(null)}
        isDark={isDark}
        onClose={() => setSheetOpen(false)}
        onSave={handleSaveExpense}
        onDelete={handleDeleteExpense}
      />

      {/* Undo / Warning Snackbar */}
      {snackbar && (
        <Snackbar
          message={snackbar.message}
          actionLabel={snackbar.actionLabel}
          onAction={snackbar.undoExpense ? handleUndoDelete : undefined}
          onDismiss={dismissSnackbar}
          variant={snackbar.variant}
        />
      )}

      {/* Native Android Kotlin/Compose Code Viewer */}
      {showAndroidCode && (
        <KotlinCodeModal onClose={() => setShowAndroidCode(false)} />
      )}
    </div>
  );
}
