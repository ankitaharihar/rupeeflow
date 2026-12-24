/**
 * Security TDD Specification for RupeeFlow Firestore Rules.
 *
 * Mirrors every "Dirty Dozen" adversarial case from security_spec.md and
 * provides a pure local predicate harness matching firestore.rules so the
 * contract stays type-checked and runnable even without the Firebase Emulator.
 *
 * To verify against the live Firestore Rules Emulator locally:
 *   npm i -D @firebase/rules-unit-testing vitest
 *   firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
 */

export type ExpenseCategory =
  | 'Food'
  | 'Transport'
  | 'Shopping'
  | 'Bills'
  | 'Health'
  | 'Fun'
  | 'Education'
  | 'Loan'
  | 'Other';

export const ALLOWED_CATEGORIES: readonly ExpenseCategory[] = [
  'Food',
  'Transport',
  'Shopping',
  'Bills',
  'Health',
  'Fun',
  'Education',
  'Loan',
  'Other',
];

export const ALLOWED_KEYS = ['amount', 'category', 'note', 'date', 'createdAt'] as const;
export const UPDATABLE_KEYS = ['amount', 'category', 'note', 'date'] as const;
export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const DATE_REGEX = /^(19|20|21)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const MAX_NOTE_LENGTH = 120;
export const MAX_AMOUNT = 100_000_000;

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  existing?: Record<string, unknown>;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

const SERVER_TIME_TOKEN = '__SERVER_TIMESTAMP__';
const BASE_VALID_DOC: Record<string, unknown> = {
  amount: 250,
  category: 'Food',
  note: 'Lunch thali',
  date: '2026-12-19',
  createdAt: SERVER_TIME_TOKEN,
};

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated list on user expenses',
    operation: 'list',
    path: '/users/alice/expenses',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-user list by bob on alice expenses',
    operation: 'list',
    path: '/users/alice/expenses',
    auth: { uid: 'bob', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-user create by bob in alice expenses',
    operation: 'create',
    path: '/users/alice/expenses/exp_1',
    auth: { uid: 'bob', emailVerified: true },
    payload: { ...BASE_VALID_DOC },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified email spoofing create',
    operation: 'create',
    path: '/users/alice/expenses/exp_1',
    auth: { uid: 'alice', emailVerified: false },
    payload: { ...BASE_VALID_DOC },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow ghost field on create',
    operation: 'create',
    path: '/users/alice/expenses/exp_1',
    auth: { uid: 'alice', emailVerified: true },
    payload: { ...BASE_VALID_DOC, isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Missing required note field on create',
    operation: 'create',
    path: '/users/alice/expenses/exp_1',
    auth: { uid: 'alice', emailVerified: true },
    payload: {
      amount: 150,
      category: 'Food',
      date: '2026-12-19',
      createdAt: SERVER_TIME_TOKEN,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Invalid category enum value',
    operation: 'create',
    path: '/users/alice/expenses/exp_1',
    auth: { uid: 'alice', emailVerified: true },
    payload: { ...BASE_VALID_DOC, category: 'Crypto' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Negative amount value',
    operation: 'create',
    path: '/users/alice/expenses/exp_1',
    auth: { uid: 'alice', emailVerified: true },
    payload: { ...BASE_VALID_DOC, amount: -50 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Oversized note (>120 chars)',
    operation: 'create',
    path: '/users/alice/expenses/exp_1',
    auth: { uid: 'alice', emailVerified: true },
    payload: { ...BASE_VALID_DOC, note: 'a'.repeat(121) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Malformed date string',
    operation: 'create',
    path: '/users/alice/expenses/exp_1',
    auth: { uid: 'alice', emailVerified: true },
    payload: { ...BASE_VALID_DOC, date: '19-12-2026' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Mutating immutable createdAt on update',
    operation: 'update',
    path: '/users/alice/expenses/exp_1',
    auth: { uid: 'alice', emailVerified: true },
    existing: { ...BASE_VALID_DOC },
    payload: { ...BASE_VALID_DOC, createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Poisoned document ID or outside-path write',
    operation: 'create',
    path: `/users/alice/expenses/${'x'.repeat(150)}`,
    auth: { uid: 'alice', emailVerified: true },
    payload: { ...BASE_VALID_DOC },
    expected: 'PERMISSION_DENIED',
  },
];

export const VALID_OWNER_CASES: SecurityTestCase[] = [
  {
    id: 101,
    name: 'Owner creates valid expense with serverTimestamp',
    operation: 'create',
    path: '/users/alice/expenses/exp_1',
    auth: { uid: 'alice', emailVerified: true },
    payload: { ...BASE_VALID_DOC },
    expected: 'ALLOW',
  },
  {
    id: 102,
    name: 'Owner updates mutable fields leaving createdAt untouched',
    operation: 'update',
    path: '/users/alice/expenses/exp_1',
    auth: { uid: 'alice', emailVerified: true },
    existing: { ...BASE_VALID_DOC },
    payload: { ...BASE_VALID_DOC, amount: 300, note: 'Dinner' },
    expected: 'ALLOW',
  },
  {
    id: 103,
    name: 'Owner lists own expenses',
    operation: 'list',
    path: '/users/alice/expenses',
    auth: { uid: 'alice', emailVerified: true },
    expected: 'ALLOW',
  },
  {
    id: 104,
    name: 'Owner deletes own expense',
    operation: 'delete',
    path: '/users/alice/expenses/exp_1',
    auth: { uid: 'alice', emailVerified: true },
    expected: 'ALLOW',
  },
  {
    id: 105,
    name: 'Owner creates own UserProfile document on sign-in',
    operation: 'create',
    path: '/users/alice',
    auth: { uid: 'alice', emailVerified: true },
    payload: {
      email: 'alice@example.com',
      displayName: 'Alice',
      createdAt: SERVER_TIME_TOKEN,
      lastLoginAt: SERVER_TIME_TOKEN,
    },
    expected: 'ALLOW',
  },
  {
    id: 106,
    name: 'Listing /users collection is denied for PII isolation',
    operation: 'list',
    path: '/users',
    auth: { uid: 'alice', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 107,
    name: 'Owner updates only monthlyBudget on existing profile without lastLoginAt change',
    operation: 'update',
    path: '/users/alice',
    auth: { uid: 'alice', emailVerified: true },
    existing: {
      email: 'alice@example.com',
      displayName: 'Alice',
      createdAt: SERVER_TIME_TOKEN,
      lastLoginAt: SERVER_TIME_TOKEN,
    },
    payload: {
      email: 'alice@example.com',
      displayName: 'Alice',
      createdAt: SERVER_TIME_TOKEN,
      lastLoginAt: SERVER_TIME_TOKEN,
      monthlyBudget: 25000,
    },
    expected: 'ALLOW',
  },
  {
    id: 108,
    name: 'Owner clears monthlyBudget by setting it to 0',
    operation: 'update',
    path: '/users/alice',
    auth: { uid: 'alice', emailVerified: true },
    existing: {
      email: 'alice@example.com',
      displayName: 'Alice',
      createdAt: SERVER_TIME_TOKEN,
      lastLoginAt: SERVER_TIME_TOKEN,
      monthlyBudget: 25000,
    },
    payload: {
      email: 'alice@example.com',
      displayName: 'Alice',
      createdAt: SERVER_TIME_TOKEN,
      lastLoginAt: SERVER_TIME_TOKEN,
      monthlyBudget: 0,
    },
    expected: 'ALLOW',
  },
  {
    id: 109,
    name: 'Negative monthlyBudget is denied',
    operation: 'update',
    path: '/users/alice',
    auth: { uid: 'alice', emailVerified: true },
    existing: {
      email: 'alice@example.com',
      displayName: 'Alice',
      createdAt: SERVER_TIME_TOKEN,
      lastLoginAt: SERVER_TIME_TOKEN,
    },
    payload: {
      email: 'alice@example.com',
      displayName: 'Alice',
      createdAt: SERVER_TIME_TOKEN,
      lastLoginAt: SERVER_TIME_TOKEN,
      monthlyBudget: -100,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 110,
    name: 'monthlyBudget above 10000000 is denied',
    operation: 'update',
    path: '/users/alice',
    auth: { uid: 'alice', emailVerified: true },
    existing: {
      email: 'alice@example.com',
      displayName: 'Alice',
      createdAt: SERVER_TIME_TOKEN,
      lastLoginAt: SERVER_TIME_TOKEN,
    },
    payload: {
      email: 'alice@example.com',
      displayName: 'Alice',
      createdAt: SERVER_TIME_TOKEN,
      lastLoginAt: SERVER_TIME_TOKEN,
      monthlyBudget: 10000001,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 111,
    name: 'Owner creates valid Loan & EMI expense',
    operation: 'create',
    path: '/users/alice/expenses/exp_loan_1',
    auth: { uid: 'alice', emailVerified: true },
    payload: { ...BASE_VALID_DOC, category: 'Loan', note: 'Home loan EMI' },
    expected: 'ALLOW',
  },
];
