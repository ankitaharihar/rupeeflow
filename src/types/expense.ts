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

export type PeriodTab = 'Today' | 'Week' | 'Month' | 'Year';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface Expense {
  id: string;
  amount: number; // stored in INR (supports paise up to 2 decimals)
  category: ExpenseCategory;
  note: string;
  date: string; // YYYY-MM-DD in local timezone
  createdAt: number;
}

export interface CategoryMeta {
  id: ExpenseCategory;
  label: string;
  color: string;
  darkColor: string;
  softBg: string;
  darkSoftBg: string;
  textColor: string;
  darkTextColor: string;
}

export const CATEGORIES: ExpenseCategory[] = [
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

export const CATEGORY_META: Record<ExpenseCategory, CategoryMeta> = {
  Food: {
    id: 'Food',
    label: 'Food',
    color: '#E0675C',
    darkColor: '#F09882',
    softBg: 'rgba(224, 103, 92, 0.15)',
    darkSoftBg: 'rgba(240, 152, 130, 0.16)',
    textColor: '#A8362C',
    darkTextColor: '#F6B5A4',
  },
  Transport: {
    id: 'Transport',
    label: 'Transport',
    color: '#4A7FE0',
    darkColor: '#82B0F5',
    softBg: 'rgba(74, 127, 224, 0.15)',
    darkSoftBg: 'rgba(130, 176, 245, 0.16)',
    textColor: '#2453A8',
    darkTextColor: '#A9C8FA',
  },
  Shopping: {
    id: 'Shopping',
    label: 'Shopping',
    color: '#C2549F',
    darkColor: '#EC95C2',
    softBg: 'rgba(194, 84, 159, 0.15)',
    darkSoftBg: 'rgba(236, 149, 194, 0.16)',
    textColor: '#912B72',
    darkTextColor: '#F4B4D5',
  },
  Bills: {
    id: 'Bills',
    label: 'Bills',
    color: '#D9902A',
    darkColor: '#ECC072',
    softBg: 'rgba(217, 144, 42, 0.15)',
    darkSoftBg: 'rgba(236, 192, 114, 0.16)',
    textColor: '#875307',
    darkTextColor: '#F4D49A',
  },
  Health: {
    id: 'Health',
    label: 'Health',
    color: '#2E9E74',
    darkColor: '#4CC395',
    softBg: 'rgba(46, 158, 116, 0.15)',
    darkSoftBg: 'rgba(76, 195, 149, 0.16)',
    textColor: '#166B4B',
    darkTextColor: '#7CD6B2',
  },
  Fun: {
    id: 'Fun',
    label: 'Fun',
    color: '#7550C8',
    darkColor: '#9B7BE6',
    softBg: 'rgba(117, 80, 200, 0.15)',
    darkSoftBg: 'rgba(155, 123, 230, 0.18)',
    textColor: '#5A36AC',
    darkTextColor: '#C4B0F2',
  },
  Education: {
    id: 'Education',
    label: 'Education',
    color: '#1E9AB3',
    darkColor: '#5CD0C7',
    softBg: 'rgba(30, 154, 179, 0.15)',
    darkSoftBg: 'rgba(92, 208, 199, 0.16)',
    textColor: '#0F6578',
    darkTextColor: '#88E0D9',
  },
  Loan: {
    id: 'Loan',
    label: 'Loan & EMI',
    color: '#8A5A2B',
    darkColor: '#E0A96D',
    softBg: 'rgba(138, 90, 43, 0.15)',
    darkSoftBg: 'rgba(224, 169, 109, 0.15)',
    textColor: '#69431F',
    darkTextColor: '#EBBF8D',
  },
  Other: {
    id: 'Other',
    label: 'Other',
    color: '#6E7385',
    darkColor: '#ADA8BF',
    softBg: 'rgba(110, 115, 133, 0.15)',
    darkSoftBg: 'rgba(173, 168, 191, 0.16)',
    textColor: '#494D5D',
    darkTextColor: '#C9C5D7',
  },
};
