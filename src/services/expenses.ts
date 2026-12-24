import {
  Timestamp,
  addDoc,
  collection,
  count,
  deleteDoc,
  doc,
  getAggregateFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  sum,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { CATEGORIES, type Expense, type ExpenseCategory } from '../types/expense';
import { OperationType, db, handleFirestoreError } from '../firebase';

export const MAX_NOTE_LENGTH = 120;
export const MAX_AMOUNT = 100_000_000;
export const EXPENSE_PAGE_SIZE = 100;
const FULL_FETCH_PAGE_SIZE = 400;
const BATCH_CHUNK_SIZE = 400;
const DATE_PATTERN = /^(19|20|21)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export type ExpenseCursor = QueryDocumentSnapshot<DocumentData> | null;

export interface ExpenseInput {
  amount: number;
  category: ExpenseCategory;
  note: string;
  date: string;
}

export interface ExpensePageResult {
  expenses: Expense[];
  hasMore: boolean;
  lastDoc: ExpenseCursor;
}

export interface ExpenseSummaryStats {
  totalCount: number;
  totalAmount: number;
}

function getExpensesPath(userId: string): string {
  return `users/${userId}/expenses`;
}

function normalizeCategory(category: unknown): ExpenseCategory {
  if (typeof category === 'string' && CATEGORIES.includes(category as ExpenseCategory)) {
    return category as ExpenseCategory;
  }
  return 'Other';
}

function sanitizeExpenseInput(input: ExpenseInput): ExpenseInput {
  const roundedAmount = Math.round(Number(input.amount) * 100) / 100;
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0 || roundedAmount > MAX_AMOUNT) {
    throw new Error('Amount must be between ₹0.01 and ₹10,00,00,000.');
  }

  const trimmedDate = input.date.trim();
  if (!DATE_PATTERN.test(trimmedDate)) {
    throw new Error('Please choose a valid date.');
  }

  return {
    amount: roundedAmount,
    category: normalizeCategory(input.category),
    note: input.note.trim().slice(0, MAX_NOTE_LENGTH),
    date: trimmedDate,
  };
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  const id = `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return id.slice(0, 128);
}

function mapSnapshotDoc(id: string, data: Record<string, unknown>): Expense | null {
  const amount = typeof data.amount === 'number' ? data.amount : Number(data.amount);
  const date = typeof data.date === 'string' ? data.date : '';
  if (!Number.isFinite(amount) || amount <= 0 || !DATE_PATTERN.test(date)) {
    return null;
  }

  let createdAt = Date.now();
  if (data.createdAt instanceof Timestamp) {
    createdAt = data.createdAt.toMillis();
  } else if (typeof data.createdAt === 'number' && Number.isFinite(data.createdAt)) {
    createdAt = data.createdAt;
  }

  return {
    id,
    amount: Math.round(amount * 100) / 100,
    category: normalizeCategory(data.category),
    note: typeof data.note === 'string' ? data.note : '',
    date,
    createdAt,
  };
}

function slicePage(docs: QueryDocumentSnapshot<DocumentData>[]): ExpensePageResult {
  const hasMore = docs.length > EXPENSE_PAGE_SIZE;
  const pageDocs = hasMore ? docs.slice(0, EXPENSE_PAGE_SIZE) : docs;
  const expenses: Expense[] = [];
  for (const snapDoc of pageDocs) {
    const mapped = mapSnapshotDoc(snapDoc.id, snapDoc.data() as Record<string, unknown>);
    if (mapped) expenses.push(mapped);
  }
  return {
    expenses,
    hasMore,
    lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
  };
}

/**
 * Live listener scoped strictly to [startISO, endISO] (current + previous period).
 * Orders by the range field `date` descending so it uses Firestore's automatic
 * single-field index with zero missing-index errors at runtime, and uses an
 * N + 1 lookahead to detect whether older pages exist for cursor pagination.
 */
export function subscribeExpensesInRange(
  userId: string,
  startISO: string,
  endISO: string,
  onData: (page: ExpensePageResult) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = getExpensesPath(userId);
  const liveQuery = query(
    collection(db, path),
    where('date', '>=', startISO),
    where('date', '<=', endISO),
    orderBy('date', 'desc'),
    limit(EXPENSE_PAGE_SIZE + 1)
  );

  return onSnapshot(
    liveQuery,
    (snapshot) => {
      onData(slicePage(snapshot.docs));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

/**
 * One-time paginated read for the next slice of expenses inside [startISO, endISO].
 * Uses the previous QueryDocumentSnapshot as cursor for deterministic pagination.
 */
export async function fetchMoreExpensesInRange(
  userId: string,
  startISO: string,
  endISO: string,
  cursor: QueryDocumentSnapshot<DocumentData>
): Promise<ExpensePageResult> {
  const path = getExpensesPath(userId);
  try {
    const nextQuery = query(
      collection(db, path),
      where('date', '>=', startISO),
      where('date', '<=', endISO),
      orderBy('date', 'desc'),
      startAfter(cursor),
      limit(EXPENSE_PAGE_SIZE + 1)
    );
    const snapshot = await getDocs(nextQuery);
    return slicePage(snapshot.docs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Lightweight 1-document existence check used only when the active period window
 * is empty, so we know whether to show the first-time empty state or the period UI.
 */
export async function hasAnyExpense(userId: string): Promise<boolean> {
  const path = getExpensesPath(userId);
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('date', 'desc'), limit(1))
    );
    return !snap.empty;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Server-side count + sum aggregation for the Settings summary card.
 * Avoids downloading every expense document just to show account totals.
 */
export async function getExpenseSummaryStats(userId: string): Promise<ExpenseSummaryStats> {
  const path = getExpensesPath(userId);
  try {
    const snapshot = await getAggregateFromServer(collection(db, path), {
      totalCount: count(),
      totalAmount: sum('amount'),
    });
    const data = snapshot.data();
    return {
      totalCount: typeof data.totalCount === 'number' ? data.totalCount : 0,
      totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Server-side sum aggregation for a date range [startISO, endISO].
 * Used for non-blocking monthly budget warnings when saving from other tabs.
 */
export async function getTotalSpentInRange(
  userId: string,
  startISO: string,
  endISO: string
): Promise<number> {
  const path = getExpensesPath(userId);
  try {
    const rangeQuery = query(
      collection(db, path),
      where('date', '>=', startISO),
      where('date', '<=', endISO)
    );
    const snapshot = await getAggregateFromServer(rangeQuery, {
      totalAmount: sum('amount'),
    });
    const total = snapshot.data().totalAmount;
    return typeof total === 'number' && Number.isFinite(total) ? total : 0;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * One-time paginated full read used only for explicit user actions:
 * CSV export, CSV import deduplication/replace, and Clear all.
 */
export async function fetchAllExpenses(userId: string): Promise<Expense[]> {
  const path = getExpensesPath(userId);
  const all: Expense[] = [];
  let cursor: ExpenseCursor = null;

  try {
    while (true) {
      const pageQuery: Query<DocumentData> = cursor
        ? query(
            collection(db, path),
            orderBy('date', 'desc'),
            startAfter(cursor),
            limit(FULL_FETCH_PAGE_SIZE)
          )
        : query(
            collection(db, path),
            orderBy('date', 'desc'),
            limit(FULL_FETCH_PAGE_SIZE)
          );

      const snapshot: QuerySnapshot<DocumentData> = await getDocs(pageQuery);
      for (const snapDoc of snapshot.docs) {
        const mapped = mapSnapshotDoc(snapDoc.id, snapDoc.data() as Record<string, unknown>);
        if (mapped) all.push(mapped);
      }

      if (snapshot.docs.length < FULL_FETCH_PAGE_SIZE) break;
      cursor = snapshot.docs[snapshot.docs.length - 1];
    }
    return all;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * One-time paginated read for a bounded date window [startISO, endISO].
 * Used for the optional "Last week" summary card on the Today tab so the live
 * listener remains scoped strictly to today + yesterday.
 */
export async function fetchExpensesInRange(
  userId: string,
  startISO: string,
  endISO: string
): Promise<Expense[]> {
  const path = getExpensesPath(userId);
  const all: Expense[] = [];
  let cursor: ExpenseCursor = null;

  try {
    while (true) {
      const pageQuery: Query<DocumentData> = cursor
        ? query(
            collection(db, path),
            where('date', '>=', startISO),
            where('date', '<=', endISO),
            orderBy('date', 'desc'),
            startAfter(cursor),
            limit(FULL_FETCH_PAGE_SIZE)
          )
        : query(
            collection(db, path),
            where('date', '>=', startISO),
            where('date', '<=', endISO),
            orderBy('date', 'desc'),
            limit(FULL_FETCH_PAGE_SIZE)
          );

      const snapshot: QuerySnapshot<DocumentData> = await getDocs(pageQuery);
      for (const snapDoc of snapshot.docs) {
        const mapped = mapSnapshotDoc(snapDoc.id, snapDoc.data() as Record<string, unknown>);
        if (mapped) all.push(mapped);
      }

      if (snapshot.docs.length < FULL_FETCH_PAGE_SIZE) break;
      cursor = snapshot.docs[snapshot.docs.length - 1];
    }
    return all;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addExpense(userId: string, input: ExpenseInput): Promise<string> {
  const path = getExpensesPath(userId);
  const sanitized = sanitizeExpenseInput(input);
  try {
    const ref = await addDoc(collection(db, path), {
      amount: sanitized.amount,
      category: sanitized.category,
      note: sanitized.note,
      date: sanitized.date,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function restoreExpense(userId: string, expense: Expense): Promise<void> {
  const docId = ID_PATTERN.test(expense.id) ? expense.id : makeDocId('exp');
  const path = `${getExpensesPath(userId)}/${docId}`;
  const sanitized = sanitizeExpenseInput(expense);
  try {
    await setDoc(doc(db, path), {
      amount: sanitized.amount,
      category: sanitized.category,
      note: sanitized.note,
      date: sanitized.date,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExpense(
  userId: string,
  expenseId: string,
  input: ExpenseInput
): Promise<void> {
  const path = `${getExpensesPath(userId)}/${expenseId}`;
  const sanitized = sanitizeExpenseInput(input);
  try {
    await updateDoc(doc(db, path), {
      amount: sanitized.amount,
      category: sanitized.category,
      note: sanitized.note,
      date: sanitized.date,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExpense(userId: string, expenseId: string): Promise<void> {
  const path = `${getExpensesPath(userId)}/${expenseId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchImportExpenses(
  userId: string,
  imported: Expense[],
  mode: 'merge' | 'replace'
): Promise<{ addedCount: number; deletedCount: number }> {
  const basePath = getExpensesPath(userId);
  const existing = await fetchAllExpenses(userId);

  let toAdd: ExpenseInput[] = [];
  let toDeleteIds: string[] = [];

  if (mode === 'replace') {
    toDeleteIds = existing.map((e) => e.id).filter((id) => ID_PATTERN.test(id));
    toAdd = imported;
  } else {
    const signatures = new Set(
      existing.map((e) => `${e.date}|${e.category}|${e.amount}|${e.note.toLowerCase()}`)
    );
    for (const item of imported) {
      const sanitized = sanitizeExpenseInput(item);
      const sig = `${sanitized.date}|${sanitized.category}|${sanitized.amount}|${sanitized.note.toLowerCase()}`;
      if (!signatures.has(sig)) {
        signatures.add(sig);
        toAdd.push(sanitized);
      }
    }
  }

  const sanitizedToAdd = toAdd.map((item) => sanitizeExpenseInput(item));

  type BatchOp =
    | { kind: 'delete'; id: string }
    | { kind: 'create'; id: string; data: ExpenseInput };

  const ops: BatchOp[] = [
    ...toDeleteIds.map((id) => ({ kind: 'delete' as const, id })),
    ...sanitizedToAdd.map((data) => ({
      kind: 'create' as const,
      id: makeDocId('imp'),
      data,
    })),
  ];

  if (ops.length === 0) {
    return { addedCount: 0, deletedCount: 0 };
  }

  try {
    for (let i = 0; i < ops.length; i += BATCH_CHUNK_SIZE) {
      const chunk = ops.slice(i, i + BATCH_CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, basePath, op.id);
        if (op.kind === 'delete') {
          batch.delete(ref);
        } else {
          batch.set(ref, {
            amount: op.data.amount,
            category: op.data.category,
            note: op.data.note,
            date: op.data.date,
            createdAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }

  return { addedCount: sanitizedToAdd.length, deletedCount: toDeleteIds.length };
}

export async function batchClearExpenses(userId: string): Promise<number> {
  const basePath = getExpensesPath(userId);
  const existing = await fetchAllExpenses(userId);
  const validIds = existing.map((e) => e.id).filter((id) => ID_PATTERN.test(id));
  if (validIds.length === 0) return 0;

  try {
    for (let i = 0; i < validIds.length; i += BATCH_CHUNK_SIZE) {
      const chunk = validIds.slice(i, i + BATCH_CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, basePath, id));
      }
      await batch.commit();
    }
    return validIds.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, basePath);
  }
}
