/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteUser,
  getAdditionalUserInfo,
  getRedirectResult,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  CATEGORY_META,
  type Expense,
  type ExpenseCategory,
  type PeriodTab,
  type ThemeMode,
} from './types/expense';
import {
  clearExpenseDraft,
  clearSessionState,
  loadDismissedLastWeek,
  loadExpenseDraft,
  loadThemeMode,
  loadViewState,
  saveDismissedLastWeek,
  saveThemeMode,
  saveViewState,
  type SavedExpenseDraft,
} from './data/storage';
import { auth, getUserFriendlyFirestoreError, googleProvider } from './firebase';
import {
  addExpense,
  batchClearExpenses,
  batchImportExpenses,
  deleteExpense,
  fetchExpensesInRange,
  fetchMoreExpensesInRange,
  getTotalSpentInRange,
  hasAnyExpense,
  restoreExpense,
  subscribeExpensesInRange,
  updateExpense,
  type ExpenseCursor,
} from './services/expenses';
import {
  deleteUserProfile,
  updateMonthlyBudget,
  upsertUserProfile,
} from './services/userProfile';
import {
  addDays,
  formatDayGroupLabel,
  getDayShortName,
  getElapsedDaysForAverage,
  getMonthShortName,
  getPeriodRange,
  getTodayISO,
  startOfWeek,
  toISODate,
} from './utils/dates';
import { formatINR } from './utils/format';
import { ExpenseBarChart, type ChartDatum } from './components/ExpenseBarChart';
import { CategoryBreakdown, type CategoryTotal } from './components/CategoryBreakdown';
import { SwipeableExpenseRow } from './components/SwipeableExpenseRow';
import { ExpenseFormSheet } from './components/ExpenseFormSheet';
import { SettingsScreen } from './components/SettingsScreen';
import { SignInScreen, sendWelcomeEmailForNewUser } from './components/SignInScreen';
import { WelcomeScreen } from './components/WelcomeScreen';
import { Snackbar } from './components/Snackbar';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { RupeeFlowLogo, LoadingScreen } from './components/RupeeFlowLogo';
import { useCountUp } from './hooks/useCountUp';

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
  const [accountDeleted, setAccountDeleted] = useState(false);
  const [signedOutStep, setSignedOutStep] = useState<'welcome' | 'signin'>('welcome');

  const [launchState] = useState(() => {
    let sharedSms: string | null = null;
    let hasSharedTarget = false;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const sharedText = [params.get('text'), params.get('title'), params.get('url')]
        .filter((v): v is string => Boolean(v && v.trim()))
        .join(' ')
        .trim();
      if (params.get('share') === 'sms' || sharedText) {
        hasSharedTarget = true;
        window.history.replaceState({}, '', window.location.pathname);
        sharedSms = sharedText || null;
      }
    }
    const viewState = loadViewState();
    const draft = hasSharedTarget ? null : loadExpenseDraft();
    return { sharedSms, viewState, draft };
  });

  const [view, setView] = useState<'reports' | 'settings'>(
    launchState.viewState?.view ?? 'reports'
  );
  const [period, setPeriod] = useState<PeriodTab>(launchState.viewState?.period ?? 'Today');
  const [tabDir, setTabDir] = useState<'none' | 'left' | 'right'>('none');
  const [offset, setOffset] = useState<number>(launchState.viewState?.offset ?? 0);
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
  const [dismissedLastWeekISO, setDismissedLastWeekISO] = useState<string | null>(() =>
    loadDismissedLastWeek()
  );
  const [lastWeekWindowExpenses, setLastWeekWindowExpenses] = useState<Expense[]>([]);
  const [lastWeekRefreshKey, setLastWeekRefreshKey] = useState(0);

  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode());
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  const [restoredDraft, setRestoredDraft] = useState<SavedExpenseDraft | null>(
    launchState.draft
  );
  const [sheetOpen, setSheetOpen] = useState(Boolean(launchState.draft));
  const [editingExpense, setEditingExpense] = useState<Expense | null>(
    launchState.draft?.mode === 'edit' ? launchState.draft.editingExpense : null
  );
  const [pendingSharedSms, setPendingSharedSms] = useState<string | null>(launchState.sharedSms);
  const pendingOpenSettingsRef = useRef(false);
  const checkedOpenSettingsRef = useRef(false);

  const [snackbar, setSnackbar] = useState<SnackbarState | null>(null);
  const [snackbarClosing, setSnackbarClosing] = useState(false);
  const [budgetBarReady, setBudgetBarReady] = useState(false);
  const snackbarTimerRef = useRef<number | null>(null);
  const snackbarExitTimerRef = useRef<number | null>(null);
  const syncedProfileUidRef = useRef<string | null>(null);
  const accountDeletedRef = useRef(false);
  const tabSwipeRef = useRef<{ x: number; y: number } | null>(null);

  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemDark);

  // Period ranges (also define the exact Firestore query window)
  const range = useMemo(() => getPeriodRange(period, offset), [period, offset]);
  const prevRange = useMemo(() => getPeriodRange(period, offset - 1), [period, offset]);
  const queryStartISO = prevRange.startISO;
  const queryEndISO = range.endISO;

  // Previous full week (Mon–Sun) and the week before it, anchored to today's week
  const todayISOKey = getTodayISO();
  const lastWeekRanges = useMemo(() => {
    const today = new Date();
    const currentWeekMonday = startOfWeek(today);
    const lastWeekStart = addDays(currentWeekMonday, -7);
    const lastWeekEnd = addDays(currentWeekMonday, -1);
    const weekBeforeStart = addDays(currentWeekMonday, -14);
    const weekBeforeEnd = addDays(currentWeekMonday, -8);
    return {
      currentWeekMondayISO: toISODate(currentWeekMonday),
      lastWeekStartISO: toISODate(lastWeekStart),
      lastWeekEndISO: toISODate(lastWeekEnd),
      weekBeforeStartISO: toISODate(weekBeforeStart),
      weekBeforeEndISO: toISODate(weekBeforeEnd),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayISOKey]);
  const isLastWeekDismissed =
    dismissedLastWeekISO === lastWeekRanges.currentWeekMondayISO;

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
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0B0B0D' : '#7550C8');
    }
    saveThemeMode(themeMode);
  }, [isDark, themeMode]);

  useEffect(() => {
    saveViewState({ view, period, offset });
  }, [view, period, offset]);

  useEffect(() => {
    return () => {
      if (snackbarTimerRef.current) window.clearTimeout(snackbarTimerRef.current);
      if (snackbarExitTimerRef.current) window.clearTimeout(snackbarExitTimerRef.current);
    };
  }, []);

  // Auth readiness gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        if (accountDeletedRef.current) {
          setAccountDeleted(true);
        }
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
        setLastWeekWindowExpenses([]);
        setSelectedCategory(null);
        setSheetOpen(false);
        setEditingExpense(null);
        setView('reports');
        setSignedOutStep('welcome');
        setSnackbar(null);
        return;
      }

      accountDeletedRef.current = false;
      setAccountDeleted(false);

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

  // Handle Google sign-in redirect result for new-user welcome email (fire-and-forget)
  useEffect(() => {
    void getRedirectResult(auth)
      .then((result) => {
        if (result && getAdditionalUserInfo(result)?.isNewUser) {
          sendWelcomeEmailForNewUser(result.user);
        }
      })
      .catch(() => {
        // Never surface redirect welcome-email errors
      });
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

  // One-time read of previous two full weeks (Mon–Sun) for the Today "Last week" card
  useEffect(() => {
    if (
      !authReady ||
      !uid ||
      view !== 'reports' ||
      period !== 'Today' ||
      offset !== 0 ||
      isLastWeekDismissed
    ) {
      return;
    }
    let cancelled = false;
    void fetchExpensesInRange(
      uid,
      lastWeekRanges.weekBeforeStartISO,
      lastWeekRanges.lastWeekEndISO
    )
      .then((items) => {
        if (!cancelled) setLastWeekWindowExpenses(items);
      })
      .catch(() => {
        if (!cancelled) setLastWeekWindowExpenses([]);
      });
    return () => {
      cancelled = true;
    };
  }, [
    authReady,
    uid,
    view,
    period,
    offset,
    isLastWeekDismissed,
    lastWeekRanges.weekBeforeStartISO,
    lastWeekRanges.lastWeekEndISO,
    lastWeekRefreshKey,
    retryKey,
  ]);

  // Auto-open Add Expense SMS parser when text arrives via PWA share_target
  useEffect(() => {
    if (!authReady || !uid || loadingExpenses || !pendingSharedSms) return;
    setRestoredDraft(null);
    setEditingExpense(null);
    setView('reports');
    setSheetOpen(true);
  }, [authReady, uid, loadingExpenses, pendingSharedSms]);

  // Read ?open=settings once on first load and immediately clear it from the URL
  useEffect(() => {
    if (checkedOpenSettingsRef.current || typeof window === 'undefined') return;
    checkedOpenSettingsRef.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('open') === 'settings') {
      pendingOpenSettingsRef.current = true;
      params.delete('open');
      const query = params.toString();
      const nextUrl = `${window.location.pathname || '/'}${query ? `?${query}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  // Open Settings after sign-in only if the initial URL had ?open=settings
  useEffect(() => {
    if (!authReady || !uid || !pendingOpenSettingsRef.current) return;
    pendingOpenSettingsRef.current = false;
    setView('settings');
  }, [authReady, uid]);

  const hideSnackbarSmooth = (expectedId?: number) => {
    if (snackbarExitTimerRef.current) window.clearTimeout(snackbarExitTimerRef.current);
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setSnackbarClosing(false);
      setSnackbar((curr) => (expectedId === undefined || curr?.id === expectedId ? null : curr));
      return;
    }
    setSnackbarClosing(true);
    snackbarExitTimerRef.current = window.setTimeout(() => {
      setSnackbar((curr) => (expectedId === undefined || curr?.id === expectedId ? null : curr));
      setSnackbarClosing(false);
    }, 180);
  };

  const showSnackbar = (
    message: string,
    undoExpense?: Expense,
    variant: 'default' | 'warning' = 'default'
  ) => {
    if (snackbarTimerRef.current) window.clearTimeout(snackbarTimerRef.current);
    if (snackbarExitTimerRef.current) window.clearTimeout(snackbarExitTimerRef.current);
    const id = Date.now();
    setSnackbarClosing(false);
    setSnackbar({
      id,
      message,
      actionLabel: undoExpense ? 'UNDO' : undefined,
      undoExpense,
      variant,
    });
    snackbarTimerRef.current = window.setTimeout(() => {
      hideSnackbarSmooth(id);
    }, undoExpense || variant === 'warning' ? 5500 : 3200);
  };

  const dismissSnackbar = () => {
    if (snackbarTimerRef.current) window.clearTimeout(snackbarTimerRef.current);
    hideSnackbarSmooth();
  };

  const openAddExpense = () => {
    clearExpenseDraft();
    setRestoredDraft(null);
    setEditingExpense(null);
    setSheetOpen(true);
  };

  const closeExpenseSheet = () => {
    clearExpenseDraft();
    setRestoredDraft(null);
    setSheetOpen(false);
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
            showSnackbar(`Added ${formatINR(data.amount)} to ${CATEGORY_META[data.category].label}`);
          }
        } else {
          showSnackbar(`Added ${formatINR(data.amount)} to ${CATEGORY_META[data.category].label}`);
          void getTotalSpentInRange(uid, currentMonthRange.startISO, currentMonthRange.endISO)
            .then((monthTotal) => {
              if (monthTotal > monthlyBudget) showOverBudgetWarning(monthTotal);
            })
            .catch(() => {});
        }
      } else {
        showSnackbar(`Added ${formatINR(data.amount)} to ${CATEGORY_META[data.category].label}`);
      }
    }

    if (
      data.date >= lastWeekRanges.weekBeforeStartISO &&
      data.date <= lastWeekRanges.lastWeekEndISO
    ) {
      setLastWeekRefreshKey((k) => k + 1);
    } else if (data.id) {
      const existing = expenses.find((item) => item.id === data.id);
      if (
        existing &&
        existing.date >= lastWeekRanges.weekBeforeStartISO &&
        existing.date <= lastWeekRanges.lastWeekEndISO
      ) {
        setLastWeekRefreshKey((k) => k + 1);
      }
    }
  };

  const handleDeleteExpense = async (target: Expense) => {
    if (!uid) return;
    try {
      await deleteExpense(uid, target.id);
      setExtraExpenses((prev) => prev.filter((item) => item.id !== target.id));
      if (
        target.date >= lastWeekRanges.weekBeforeStartISO &&
        target.date <= lastWeekRanges.lastWeekEndISO
      ) {
        setLastWeekRefreshKey((k) => k + 1);
      }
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
      if (
        restored.date >= lastWeekRanges.weekBeforeStartISO &&
        restored.date <= lastWeekRanges.lastWeekEndISO
      ) {
        setLastWeekRefreshKey((k) => k + 1);
      }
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
    setLastWeekRefreshKey((k) => k + 1);
    const suffix = skipped > 0 ? ` (${skipped} skipped)` : '';
    showSnackbar(`Imported ${addedCount} ${addedCount === 1 ? 'expense' : 'expenses'}${suffix}`);
    setView('reports');
  };

  const handleClearAll = async () => {
    if (!uid) throw new Error('Please sign in to clear expenses.');
    await batchClearExpenses(uid);
    setExtraExpenses([]);
    setLastWeekWindowExpenses([]);
    setHasMoreExpenses(false);
    setLastDoc(null);
    setAccountHasExpenses(false);
    setSelectedCategory(null);
    showSnackbar('All expenses cleared');
  };

  const handleSignOut = async () => {
    clearSessionState();
    await signOut(auth);
  };

  const handleDeleteAccount = async (onProgress: (label: string) => void) => {
    const currentUser = auth.currentUser;
    if (!currentUser || !uid || currentUser.uid !== uid) {
      throw new Error('Please sign in again before deleting your account.');
    }

    const RECENT_SIGN_IN_MS = 4 * 60 * 1000;
    const REAUTH_REFOCUS_GRACE_MS = 5_000;
    const REAUTH_TIMEOUT_MS = 120_000;
    const REAUTH_FAIL_MESSAGE =
      "Couldn't confirm your sign-in. Tip: sign out, sign in again, and delete within 5 minutes.";

    const reauthenticateWithGuard = (targetUser: User) =>
      new Promise<Awaited<ReturnType<typeof reauthenticateWithPopup>>>((resolve, reject) => {
        let settled = false;
        let refocusTimer: number | null = null;
        let maxTimer: number | null = null;

        const cleanup = () => {
          if (refocusTimer !== null) {
            window.clearTimeout(refocusTimer);
            refocusTimer = null;
          }
          if (maxTimer !== null) {
            window.clearTimeout(maxTimer);
            maxTimer = null;
          }
          window.removeEventListener('focus', scheduleRefocusCancel);
          document.removeEventListener('visibilitychange', handleVisibilityChange);
        };

        const finishResolve = (cred: Awaited<ReturnType<typeof reauthenticateWithPopup>>) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(cred);
        };

        const finishReject = (err: unknown) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        };

        const scheduleRefocusCancel = () => {
          if (settled || refocusTimer !== null) return;
          refocusTimer = window.setTimeout(() => {
            finishReject(new Error(REAUTH_FAIL_MESSAGE));
          }, REAUTH_REFOCUS_GRACE_MS);
        };

        const handleVisibilityChange = () => {
          if (document.visibilityState === 'visible') {
            scheduleRefocusCancel();
          }
        };

        maxTimer = window.setTimeout(() => {
          finishReject(new Error(REAUTH_FAIL_MESSAGE));
        }, REAUTH_TIMEOUT_MS);

        window.addEventListener('focus', scheduleRefocusCancel);
        document.addEventListener('visibilitychange', handleVisibilityChange);

        void reauthenticateWithPopup(targetUser, googleProvider).then(finishResolve, finishReject);
      });

    const formatDeleteError = (err: unknown): Error => {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/popup-blocked' ||
        code === 'auth/requires-recent-login'
      ) {
        return new Error(REAUTH_FAIL_MESSAGE);
      }
      if (code === 'auth/network-request-failed') {
        return new Error('Network error. Check your connection and try again.');
      }
      if (code === 'auth/user-mismatch') {
        return new Error('Please verify using the same Google account you are signed in with.');
      }
      const message = getUserFriendlyFirestoreError(
        err,
        'Could not delete your account right now. Please try again.'
      );
      return new Error(message);
    };

    try {
      // Step 1: Skip re-auth when the last sign-in was within 4 minutes; otherwise guard the popup
      const lastSignInStr = currentUser.metadata?.lastSignInTime;
      const lastSignInMs = lastSignInStr ? Date.parse(lastSignInStr) : NaN;
      const isRecentSignIn =
        Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs < RECENT_SIGN_IN_MS;

      if (!isRecentSignIn) {
        onProgress('Confirming your Google account...');
        try {
          const credential = await reauthenticateWithGuard(currentUser);
          if (credential.user.uid !== uid) {
            throw new Error('Please verify using the same Google account you are signed in with.');
          }
        } catch (reauthErr) {
          const code =
            typeof reauthErr === 'object' && reauthErr !== null && 'code' in reauthErr
              ? String((reauthErr as { code?: unknown }).code)
              : '';
          if (
            code === 'auth/user-mismatch' ||
            (reauthErr instanceof Error && reauthErr.message.includes('same Google account'))
          ) {
            throw new Error('Please verify using the same Google account you are signed in with.');
          }
          throw new Error(REAUTH_FAIL_MESSAGE);
        }
      }

      // Step 2: Delete all expense documents in batches of up to 400
      onProgress('Deleting your expenses...');
      await batchClearExpenses(uid);

      // Step 3: Delete the user profile document (including monthly budget)
      onProgress('Deleting your profile and budget...');
      await deleteUserProfile(uid);

      // Step 4: Delete the Firebase Auth user only after all Firestore data is deleted
      onProgress('Deleting your account...');
      accountDeletedRef.current = true;
      try {
        await deleteUser(currentUser);
      } catch (authErr) {
        accountDeletedRef.current = false;
        throw authErr;
      }

      clearSessionState();
      setAccountDeleted(true);
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
      }
    } catch (err) {
      if (err instanceof Error && !('code' in err)) {
        // Re-throw already friendly validation messages verbatim
        if (
          err.message === REAUTH_FAIL_MESSAGE ||
          err.message.includes('same Google account') ||
          err.message.includes('sign in again')
        ) {
          throw err;
        }
      }
      throw formatDeleteError(err);
    }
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

  const animatedTotal = useCountUp(totalAmount, 400);

  const prevTotalAmount = useMemo(
    () => prevExpenses.reduce((sum, e) => sum + e.amount, 0),
    [prevExpenses]
  );

  const showBudgetCard =
    view === 'reports' &&
    !loadingExpenses &&
    !loadError &&
    period === 'Month' &&
    offset === 0 &&
    monthlyBudget > 0;

  useEffect(() => {
    if (!showBudgetCard) {
      setBudgetBarReady(false);
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      setBudgetBarReady(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [showBudgetCard]);

  const elapsedDays = getElapsedDaysForAverage(range, period, offset);
  const dailyAverage = elapsedDays > 0 ? totalAmount / elapsedDays : 0;

  const amountDiff =
    prevTotalAmount > 0 ? totalAmount - prevTotalAmount : null;
  const prevPeriodName =
    period === 'Today'
      ? offset === 0
        ? 'yesterday'
        : 'the previous day'
      : range.previousLabel.replace(/^vs\s+/, '');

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

  // Previous full week (Mon–Sun) summary for the Today tab card
  const lastWeekSummary = useMemo(() => {
    const lastWeekItems = lastWeekWindowExpenses.filter(
      (e) =>
        e.date >= lastWeekRanges.lastWeekStartISO &&
        e.date <= lastWeekRanges.lastWeekEndISO
    );
    if (lastWeekItems.length === 0) return null;

    const total = lastWeekItems.reduce((sum, e) => sum + e.amount, 0);
    if (total <= 0) return null;

    const weekBeforeTotal = lastWeekWindowExpenses
      .filter(
        (e) =>
          e.date >= lastWeekRanges.weekBeforeStartISO &&
          e.date <= lastWeekRanges.weekBeforeEndISO
      )
      .reduce((sum, e) => sum + e.amount, 0);

    const catTotals = new Map<ExpenseCategory, number>();
    for (const e of lastWeekItems) {
      catTotals.set(e.category, (catTotals.get(e.category) ?? 0) + e.amount);
    }

    let topCategory: ExpenseCategory = lastWeekItems[0].category;
    let topAmount = 0;
    for (const [cat, amt] of catTotals.entries()) {
      if (amt > topAmount) {
        topAmount = amt;
        topCategory = cat;
      }
    }

    return {
      total,
      diff: weekBeforeTotal > 0 ? total - weekBeforeTotal : null,
      topCategoryLabel: CATEGORY_META[topCategory].label,
      topAmount,
    };
  }, [lastWeekWindowExpenses, lastWeekRanges]);

  const handleDismissLastWeek = () => {
    saveDismissedLastWeek(lastWeekRanges.currentWeekMondayISO);
    setDismissedLastWeekISO(lastWeekRanges.currentWeekMondayISO);
  };

  // Bar chart series
  const chartData = useMemo<ChartDatum[]>(() => {
    const todayISO = getTodayISO();
    if (period === 'Today') {
      return categoryBreakdown.map((item) => ({
        key: item.category,
        label: CATEGORY_META[item.category].label.slice(0, 4),
        fullLabel: CATEGORY_META[item.category].label,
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
    return <LoadingScreen />;
  }

  // Sign-in gate before opening app (or post-deletion confirmation screen)
  if (!user) {
    if (accountDeleted) {
      return (
        <div className="min-h-screen rf-top-wash text-[var(--rf-text)] flex flex-col items-center justify-center px-5 py-12">
          <section className="w-full max-w-sm rf-card px-7 py-9 text-center animate-hero-in">
            <div className="w-12 h-12 mx-auto rounded-full bg-[var(--rf-success-soft)] text-[var(--rf-success-text)] flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="mt-5 text-xl font-semibold tracking-tight text-[var(--rf-text)]">
              Your account and data have been deleted
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[var(--rf-muted)]">
              Your RupeeFlow profile, saved expenses, and monthly budget have been permanently removed.
            </p>
            <button
              type="button"
              onClick={() => {
                accountDeletedRef.current = false;
                setAccountDeleted(false);
                setSignedOutStep('signin');
              }}
              className="mt-6 w-full h-12 rounded-full rf-btn-primary text-sm font-medium rf-press cursor-pointer"
            >
              Back to sign in
            </button>
          </section>
        </div>
      );
    }
    if (signedOutStep === 'welcome') {
      return (
        <WelcomeScreen
          isDark={isDark}
          onToggleTheme={toggleQuickTheme}
          onGetStarted={() => setSignedOutStep('signin')}
        />
      );
    }
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => setSignedOutStep('welcome')}
          aria-label="Back to welcome screen"
          className="fixed top-[max(0.875rem,env(safe-area-inset-top))] left-4 z-10 h-10 px-3 rounded-full text-sm font-medium text-[var(--rf-muted)] hover:text-[var(--rf-text)] hover:bg-[var(--rf-surface)] flex items-center gap-1.5 rf-press cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <SignInScreen isDark={isDark} onToggleTheme={toggleQuickTheme} />
      </div>
    );
  }

  const showFirstTimeEmptyState =
    expenses.length === 0 && accountHasExpenses === false && offset === 0;

  const heroLabel =
    period === 'Today'
      ? "Today's spend"
      : period === 'Week'
      ? "This week's spend"
      : period === 'Month'
      ? "This month's spend"
      : "This year's spend";

  const selectPeriodTab = (tab: PeriodTab) => {
    if (tab === period) return;
    const prevIdx = PERIOD_TABS.indexOf(period);
    const nextIdx = PERIOD_TABS.indexOf(tab);
    setTabDir(nextIdx > prevIdx ? 'right' : 'left');
    setPeriod(tab);
    setOffset(0);
    setSelectedCategory(null);
  };

  const handleTabSwipeStart = (e: React.TouchEvent<HTMLDivElement>) => {
    tabSwipeRef.current = null;
    if (view !== 'reports' || sheetOpen || loadingExpenses || loadError) return;
    if (e.touches.length !== 1) return;

    const touch = e.touches[0];
    const EDGE_GUARD_PX = 24;
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    if (touch.clientX < EDGE_GUARD_PX || touch.clientX > viewportWidth - EDGE_GUARD_PX) {
      return;
    }

    const target = e.target;
    if (
      target instanceof Element &&
      target.closest(
        '[data-swipe-row], [data-no-tab-swipe], [role="dialog"], [aria-modal="true"], input, textarea, select'
      )
    ) {
      return;
    }

    tabSwipeRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTabSwipeMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length > 1) {
      tabSwipeRef.current = null;
    }
  };

  const handleTabSwipeEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = tabSwipeRef.current;
    tabSwipeRef.current = null;
    if (!start || view !== 'reports' || sheetOpen || e.changedTouches.length === 0) return;

    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;

    if (Math.abs(dx) < 60 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;

    const currentIdx = PERIOD_TABS.indexOf(period);
    if (dx < 0 && currentIdx < PERIOD_TABS.length - 1) {
      selectPeriodTab(PERIOD_TABS[currentIdx + 1]);
    } else if (dx > 0 && currentIdx > 0) {
      selectPeriodTab(PERIOD_TABS[currentIdx - 1]);
    }
  };

  return (
    <div
      className="min-h-screen bg-[var(--rf-bg)] text-[var(--rf-text)] animate-app-fade transition-colors duration-200"
      onTouchStart={handleTabSwipeStart}
      onTouchMove={handleTabSwipeMove}
      onTouchEnd={handleTabSwipeEnd}
      onTouchCancel={() => {
        tabSwipeRef.current = null;
      }}
    >
      {/* Top container enclosing Header, Tabs & Hero */}
      <div className={view === 'reports' ? 'rf-top-wash' : 'bg-[var(--rf-bg)]'}>
        {/* Top App Bar */}
        <header className="bg-[var(--rf-header-bg)] text-[var(--rf-header-ink)] pt-[env(safe-area-inset-top)] transition-colors duration-200">
          <OfflineIndicator />
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {view === 'settings' ? (
                <button
                  type="button"
                  onClick={() => setView('reports')}
                  aria-label="Back to reports"
                  className="w-10 h-10 flex items-center justify-center rounded-full rf-icon-btn text-[var(--rf-text)] rf-press cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
              ) : (
                <RupeeFlowLogo size={32} className="ring-1 ring-white/45 rounded-[8px] dark:ring-0" />
              )}
              <h1 className="text-lg font-semibold tracking-tight whitespace-nowrap truncate text-[var(--rf-header-ink)]">
                {view === 'settings' ? 'Settings' : 'RupeeFlow'}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {view === 'reports' && <PWAInstallButton variant="compact" />}
              <button
                type="button"
                onClick={toggleQuickTheme}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                className="w-10 h-10 flex items-center justify-center rounded-full rf-icon-btn text-[var(--rf-text)] rf-press cursor-pointer"
              >
                {isDark ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
              </button>
              {view === 'reports' && (
                <button
                  type="button"
                  onClick={() => setView('settings')}
                  aria-label="Open settings"
                  className="w-10 h-10 flex items-center justify-center rounded-full rf-icon-btn text-[var(--rf-text)] rf-press cursor-pointer"
                >
                  <Settings className="w-[18px] h-[18px]" />
                </button>
              )}
            </div>
          </div>

          {/* Pill-shaped Period Tabs: Today, Week, Month, Year */}
          {view === 'reports' && (
            <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-1 pb-2">
              <nav
                aria-label="Report period"
                className="rf-segment rounded-full p-1 grid grid-cols-4 max-w-md mx-auto"
              >
                {PERIOD_TABS.map((tab) => {
                  const active = period === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => selectPeriodTab(tab)}
                      className={`h-9 rounded-full text-[13px] font-medium rf-press cursor-pointer whitespace-nowrap transition-all duration-200 ease-out ${
                        active
                          ? 'bg-[var(--rf-primary-pill)] text-[var(--rf-primary-ink)] font-semibold shadow-sm'
                          : 'text-[var(--rf-muted)] hover:text-[var(--rf-text)]'
                      }`}
                    >
                      {tab}
                    </button>
                  );
                })}
              </nav>
            </div>
          )}
        </header>

        {/* Centered Period Selector + Compact Hero */}
        {view === 'reports' && !loadingExpenses && !loadError && !showFirstTimeEmptyState && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-3 pb-3">
            {/* Period Prev / Next Switcher */}
            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => {
                  setTabDir('left');
                  setOffset((o) => o - 1);
                  setSelectedCategory(null);
                }}
                aria-label="Previous period"
                className="w-9 h-9 flex items-center justify-center rounded-full rf-icon-btn text-[var(--rf-text)] rf-press cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-[18px] h-[18px]" />
              </button>

              <div className="flex items-center justify-center gap-2 min-w-[140px]">
                <span className="text-[15px] font-semibold text-[var(--rf-text)] truncate">
                  {range.label}
                </span>
                {offset !== 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTabDir('right');
                      setOffset(0);
                    }}
                    className="text-xs font-medium text-[var(--rf-primary-text)] hover:underline cursor-pointer whitespace-nowrap shrink-0 rf-press"
                  >
                    Current
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setTabDir('right');
                  setOffset((o) => Math.min(0, o + 1));
                  setSelectedCategory(null);
                }}
                disabled={offset >= 0}
                aria-label="Next period"
                className="w-9 h-9 flex items-center justify-center rounded-full rf-icon-btn text-[var(--rf-text)] disabled:opacity-35 disabled:cursor-not-allowed rf-press cursor-pointer shrink-0"
              >
                <ChevronRight className="w-[18px] h-[18px]" />
              </button>
            </div>

            {/* Optional Last week summary card (Today tab, current week only) */}
            {period === 'Today' &&
              offset === 0 &&
              !isLastWeekDismissed &&
              lastWeekSummary && (
                <section
                  aria-label="Last week summary"
                  className="rf-card mt-3 px-3.5 py-3 animate-hero-in flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--rf-text)] tabular-nums">
                      Last week you spent {formatINR(lastWeekSummary.total)}
                    </p>
                    {lastWeekSummary.diff !== null &&
                      Math.abs(lastWeekSummary.diff) >= 0.01 && (
                        <p
                          className={`mt-0.5 text-xs font-medium tabular-nums ${
                            lastWeekSummary.diff > 0
                              ? 'text-[var(--rf-danger-text)]'
                              : 'text-[var(--rf-success-text)]'
                          }`}
                        >
                          {lastWeekSummary.diff > 0
                            ? `▲ ${formatINR(lastWeekSummary.diff)} more than the week before`
                            : `▼ ${formatINR(Math.abs(lastWeekSummary.diff))} less than the week before`}
                        </p>
                      )}
                    <p className="mt-0.5 text-xs text-[var(--rf-muted)] tabular-nums">
                      Most on {lastWeekSummary.topCategoryLabel} ({formatINR(lastWeekSummary.topAmount)})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDismissLastWeek}
                    aria-label="Dismiss last week summary"
                    className="w-7 h-7 -mr-1 -mt-0.5 flex items-center justify-center rounded-full text-[var(--rf-muted)] hover:bg-[var(--rf-raised)] hover:text-[var(--rf-text)] rf-press cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </section>
              )}

            {/* Compact Centered Hero Spending Summary */}
            <section
              key={`hero-${period}-${offset}`}
              aria-label="Spending summary"
              className="py-3 text-center animate-hero-in dark:bg-[#B9A7F5] dark:text-[#17141F] dark:rounded-[24px] dark:px-5 dark:py-5 dark:mt-3"
            >
              <p className="text-xs font-medium text-[var(--rf-muted)] dark:text-[#2A233A]">
                {heroLabel}
              </p>
              <p className="text-[40px] sm:text-[48px] leading-tight font-bold tracking-tight tabular-nums text-[var(--rf-text)] dark:text-[#17141F] mt-0.5 break-words">
                {formatINR(animatedTotal)}
              </p>

              <p className="mt-1 text-xs text-[var(--rf-muted)] dark:text-[#2A233A] tabular-nums whitespace-nowrap">
                <strong className="font-medium text-[var(--rf-text)] dark:text-[#17141F]">
                  {currentExpenses.length}
                </strong>{' '}
                {currentExpenses.length === 1 ? 'expense' : 'expenses'}
                {period !== 'Today' && (
                  <>
                    {' · '}
                    Avg{' '}
                    <strong className="font-medium text-[var(--rf-text)] dark:text-[#17141F]">
                      {formatINR(dailyAverage)}
                    </strong>{' '}
                    / day
                  </>
                )}
              </p>

              {amountDiff !== null && Math.abs(amountDiff) >= 0.01 && (
                <p className="mt-1">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-medium tabular-nums ${
                      amountDiff > 0
                        ? 'text-[var(--rf-danger-text)] dark:text-[#6B1616]'
                        : 'text-[var(--rf-success-text)] dark:text-[#0B3F22]'
                    }`}
                  >
                    <span>
                      {amountDiff > 0
                        ? `▲ ${formatINR(amountDiff)} more than ${prevPeriodName}`
                        : `▼ ${formatINR(Math.abs(amountDiff))} less than ${prevPeriodName}`}
                    </span>
                  </span>
                </p>
              )}

              {!budgetLoading && monthlyBudget <= 0 && (
                <p className="mt-1">
                  <button
                    type="button"
                    onClick={() => setView('settings')}
                    className="text-xs font-medium text-[var(--rf-primary-text)] dark:text-[#17141F] dark:font-semibold dark:underline hover:underline cursor-pointer rf-press"
                  >
                    Set a monthly budget
                  </button>
                </p>
              )}
            </section>
          </div>
        )}

        {/* Centered Hero Skeleton while loading */}
        {view === 'reports' && loadingExpenses && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-3 pb-3 flex flex-col items-center">
            <div className="flex items-center gap-4">
              <div className="w-9 h-9 rounded-full skeleton-shimmer" />
              <div className="w-32 h-4 rounded-md skeleton-shimmer" />
              <div className="w-9 h-9 rounded-full skeleton-shimmer" />
            </div>
            <div className="py-3 flex flex-col items-center">
              <div className="w-24 h-3 rounded-md skeleton-shimmer" />
              <div className="w-44 sm:w-52 h-11 rounded-2xl skeleton-shimmer mt-1.5" />
              <div className="w-36 h-3 rounded-md skeleton-shimmer mt-2" />
            </div>
          </div>
        )}
      </div>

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
          onDeleteAccount={handleDeleteAccount}
          onImportExpenses={handleImportExpenses}
          onClearAll={handleClearAll}
          onNotify={(msg) => showSnackbar(msg)}
        />
      ) : loadingExpenses ? (
        <main
          aria-busy="true"
          aria-label="Loading your expenses"
          className="max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-[max(7.5rem,calc(env(safe-area-inset-bottom)+5.5rem))]"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div className="lg:col-span-7 space-y-3">
              {/* Chart skeleton */}
              <div className="rf-card p-5 sm:p-6">
                <div className="w-36 h-4 rounded-md skeleton-shimmer mb-5" />
                <div className="h-44 flex items-end justify-between gap-2 px-1">
                  <div className="flex-1 h-12 rounded-t-lg skeleton-shimmer" />
                  <div className="flex-1 h-24 rounded-t-lg skeleton-shimmer" />
                  <div className="flex-1 h-16 rounded-t-lg skeleton-shimmer" />
                  <div className="flex-1 h-28 rounded-t-lg skeleton-shimmer" />
                  <div className="flex-1 h-20 rounded-t-lg skeleton-shimmer" />
                  <div className="flex-1 h-32 rounded-t-lg skeleton-shimmer" />
                  <div className="flex-1 h-14 rounded-t-lg skeleton-shimmer" />
                </div>
              </div>

              {/* Category list skeleton */}
              <div className="rf-card p-5 sm:p-6">
                <div className="w-28 h-4 rounded-md skeleton-shimmer mb-4" />
                <div className="space-y-3">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="flex items-center gap-3 py-1">
                      <div className="w-10 h-10 rounded-full skeleton-shimmer shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="flex justify-between gap-2">
                          <div className="w-24 h-3.5 rounded-md skeleton-shimmer" />
                          <div className="w-14 h-3.5 rounded-md skeleton-shimmer" />
                        </div>
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1 h-2 rounded-full skeleton-shimmer" />
                          <div className="w-8 h-3 rounded-md skeleton-shimmer shrink-0" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Expense rows skeleton */}
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between px-1">
                <div className="w-20 h-4 rounded-md skeleton-shimmer" />
                <div className="w-28 h-3 rounded-md skeleton-shimmer" />
              </div>
              <div className="rf-card overflow-hidden">
                <div className="px-4 py-2.5 bg-[var(--rf-raised)]/60 border-b border-[var(--rf-border)] flex justify-between">
                  <div className="w-20 h-3 rounded-md skeleton-shimmer" />
                  <div className="w-14 h-3 rounded-md skeleton-shimmer" />
                </div>
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className={`px-4 py-3.5 flex items-center gap-3 ${
                      i < 3 ? 'border-b border-[var(--rf-border)]' : ''
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full skeleton-shimmer shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="w-32 h-3.5 rounded-md skeleton-shimmer" />
                      <div className="w-20 h-3 rounded-md skeleton-shimmer" />
                    </div>
                    <div className="w-16 h-4 rounded-md skeleton-shimmer shrink-0" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </main>
      ) : loadError ? (
        <main className="max-w-lg mx-auto px-4 pt-8 pb-24">
          <section
            role="alert"
            className="rf-card px-6 py-10 text-center border border-[var(--rf-danger-border)]"
          >
            <div className="w-12 h-12 mx-auto rounded-full bg-[var(--rf-danger-soft)] text-[var(--rf-danger-text)] flex items-center justify-center">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-[var(--rf-text)]">
              Could not load expenses
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--rf-muted)] max-w-sm mx-auto break-words">
              {loadError}
            </p>
            <button
              type="button"
              onClick={() => setRetryKey((k) => k + 1)}
              className="mt-6 h-11 px-6 rounded-full rf-btn-primary text-sm font-medium inline-flex items-center gap-2 rf-press cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Try again</span>
            </button>
          </section>
        </main>
      ) : showFirstTimeEmptyState ? (
        <main className="max-w-lg mx-auto px-4 pt-8 pb-[max(7.5rem,calc(env(safe-area-inset-bottom)+5.5rem))]">
          <section className="rf-card px-6 py-10 text-center animate-hero-in">
            <div className="flex justify-center">
              <RupeeFlowLogo size={56} />
            </div>
            <h2 className="mt-5 text-xl font-semibold text-[var(--rf-text)]">
              No expenses yet
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--rf-muted)] max-w-xs mx-auto">
              Start tracking your daily spending in Indian Rupees. Your expenses sync securely to your Google account.
            </p>
            <div className="mt-6 flex flex-col gap-2.5 items-center">
              <button
                type="button"
                onClick={openAddExpense}
                className="w-full max-w-[260px] h-12 rounded-full rf-btn-primary text-sm font-medium flex items-center justify-center gap-2 rf-press cursor-pointer"
              >
                <Plus className="w-5 h-5" strokeWidth={2.2} />
                <span>Add your first expense</span>
              </button>
              <button
                type="button"
                onClick={() => setView('settings')}
                className="h-11 px-5 rounded-full text-sm font-medium text-[var(--rf-primary-text)] hover:bg-[var(--rf-primary-soft)] rf-press cursor-pointer"
              >
                Import CSV backup
              </button>
            </div>
          </section>
        </main>
      ) : (
        <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-1 pb-[max(7.5rem,calc(env(safe-area-inset-bottom)+5.5rem))]">
          {hasMoreExpenses && (
            <div className="mb-3 rounded-[20px] dark:rounded-[24px] bg-[var(--rf-warning-soft)] border border-[var(--rf-warning-border)] px-4 py-3 flex items-center justify-between gap-3">
              <p className="text-xs font-medium text-[var(--rf-warning-text)]">
                Showing latest {expenses.length} entries for this range. Load more for complete totals.
              </p>
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="text-xs font-semibold text-[var(--rf-warning-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 rf-press"
              >
                {loadingMore ? 'Loading...' : 'Load more'}
              </button>
            </div>
          )}

          {/* Responsive 2-column layout on desktop, single-column mobile flow */}
          <div
            key={`${period}-${offset}`}
            className={`grid grid-cols-1 lg:grid-cols-12 gap-3 items-start ${
              tabDir === 'right'
                ? 'animate-tab-right'
                : tabDir === 'left'
                ? 'animate-tab-left'
                : 'animate-tab-in'
            }`}
          >
            {/* Left column: Optional Monthly Budget Bar + Bar Chart + Where it went */}
            <div className="lg:col-span-7 space-y-3">
              {/* Simple Monthly Budget Card (current month only, when budget is set) */}
              {showBudgetCard && (() => {
                const rawPercent = (totalAmount / monthlyBudget) * 100;
                const displayPercent = Math.round(rawPercent);
                const isOver = totalAmount > monthlyBudget;
                const isNear = !isOver && rawPercent >= 80;
                const diffAmount = Math.round(Math.abs(monthlyBudget - totalAmount) * 100) / 100;
                const barFraction = Math.min(1, Math.max(0, rawPercent / 100));
                const barColorClass = isOver
                  ? 'bg-[var(--rf-danger)]'
                  : isNear
                  ? 'bg-[var(--rf-warning)]'
                  : 'bg-[var(--rf-budget-fill)]';
                const statusTextClass = isOver
                  ? 'text-[var(--rf-danger-text)]'
                  : isNear
                  ? 'text-[var(--rf-warning-text)]'
                  : 'text-[var(--rf-muted)]';

                return (
                  <section
                    aria-label="Monthly budget progress"
                    className="rf-card p-4 animate-card-in stagger-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-[var(--rf-text)]">
                        Monthly budget
                      </h2>
                      <button
                        type="button"
                        onClick={() => setView('settings')}
                        className="text-xs font-medium text-[var(--rf-primary-text)] hover:underline cursor-pointer rf-press"
                      >
                        Edit
                      </button>
                    </div>

                    <p className="mt-1.5 text-sm font-semibold text-[var(--rf-text)] tabular-nums">
                      {formatINR(totalAmount)} of {formatINR(monthlyBudget)} used ({displayPercent}%)
                    </p>

                    <div
                      role="progressbar"
                      aria-label="Monthly budget used"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.min(100, Math.max(0, displayPercent))}
                      className="mt-2.5 h-2 w-full rounded-full bg-[var(--rf-track)] overflow-hidden"
                    >
                      <div
                        className={`h-full w-full rounded-full origin-left transition-transform duration-300 ease-out ${barColorClass}`}
                        style={{ transform: `scaleX(${budgetBarReady ? barFraction : 0})` }}
                      />
                    </div>

                    <p className={`mt-2 text-xs font-medium tabular-nums ${statusTextClass}`}>
                      {isOver ? `Over budget by ${formatINR(diffAmount)}` : `${formatINR(diffAmount)} left`}
                    </p>
                  </section>
                );
              })()}

              {/* Bar Chart (Week, Month, Year only) */}
              {period !== 'Today' && (
                <div className={`animate-card-in ${showBudgetCard ? 'stagger-2' : 'stagger-1'}`}>
                  <ExpenseBarChart period={period} data={chartData} isDark={isDark} />
                </div>
              )}

              {/* Where it went */}
              <div
                className={`animate-card-in ${
                  period === 'Today'
                    ? showBudgetCard
                      ? 'stagger-2'
                      : 'stagger-1'
                    : showBudgetCard
                    ? 'stagger-3'
                    : 'stagger-2'
                }`}
              >
                <CategoryBreakdown
                  items={categoryBreakdown}
                  selectedCategory={selectedCategory}
                  onSelectCategory={setSelectedCategory}
                  isDark={isDark}
                />
              </div>
            </div>

            {/* Right column: Expenses grouped by date */}
            <section
              aria-label="Expenses list"
              className={`lg:col-span-5 space-y-3 animate-card-in ${
                period === 'Today'
                  ? showBudgetCard
                    ? 'stagger-3'
                    : 'stagger-2'
                  : showBudgetCard
                  ? 'stagger-4'
                  : 'stagger-3'
              }`}
            >
              <div className="flex items-center justify-between px-1">
                <h2 className="text-base font-semibold text-[var(--rf-text)]">
                  {selectedCategory
                    ? `${CATEGORY_META[selectedCategory].label} expenses`
                    : 'Expenses'}
                </h2>
                <span className="text-xs font-medium text-[var(--rf-muted)]">
                  Swipe left to delete
                </span>
              </div>

              {groupedExpenses.length === 0 ? (
                <div className="rf-card p-8 text-center">
                  <p className="text-sm font-medium text-[var(--rf-text)]">
                    {selectedCategory
                      ? `No ${CATEGORY_META[selectedCategory].label} expenses in this period`
                      : 'No expenses in this period yet'}
                  </p>
                  <p className="text-xs text-[var(--rf-muted)] mt-1">
                    {selectedCategory
                      ? 'Tap Show all to see every category.'
                      : 'Tap the + button to add an expense.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {groupedExpenses.map((group, groupIdx) => {
                    const staggerClass = `stagger-${Math.min(8, groupIdx + 2)}`;
                    return (
                      <div
                        key={group.date}
                        className={`rf-card overflow-hidden animate-card-in ${staggerClass}`}
                      >
                        <div className="flex items-center justify-between px-4 py-2.5 bg-[var(--rf-raised)]/55 border-b border-[var(--rf-border)]">
                          <span className="text-xs font-medium text-[var(--rf-muted)]">
                            {formatDayGroupLabel(group.date)}
                          </span>
                          <span className="text-xs font-semibold tabular-nums text-[var(--rf-text)]">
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
                                clearExpenseDraft();
                                setRestoredDraft(null);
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
                    );
                  })}

                  {hasMoreExpenses && (
                    <button
                      type="button"
                      onClick={handleLoadMore}
                      disabled={loadingMore}
                      className="w-full h-11 rf-card hover:bg-[var(--rf-raised)] text-sm font-medium text-[var(--rf-primary-text)] flex items-center justify-center gap-2 rf-press cursor-pointer disabled:opacity-60"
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

      {/* Primary Bottom-Right Circular "+" Floating Action Button */}
      {view === 'reports' && !loadingExpenses && !loadError && (
        <div className="fixed bottom-[calc(20px+env(safe-area-inset-bottom))] right-5 z-40">
          <button
            type="button"
            onClick={openAddExpense}
            aria-label="Add expense"
            className="w-14 h-14 sm:w-[60px] sm:h-[60px] rounded-full rf-fab flex items-center justify-center rf-press cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--rf-primary)]/35"
          >
            <Plus className="w-7 h-7" strokeWidth={2.25} />
          </button>
        </div>
      )}

      {/* Add / Edit Expense Bottom Sheet */}
      <ExpenseFormSheet
        isOpen={sheetOpen}
        editingExpense={editingExpense}
        initialDraft={restoredDraft}
        initialSharedSms={pendingSharedSms}
        onConsumeSharedSms={() => setPendingSharedSms(null)}
        isDark={isDark}
        onClose={closeExpenseSheet}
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
          closing={snackbarClosing}
        />
      )}
    </div>
  );
}
