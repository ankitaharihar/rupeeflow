export type ExpenseCategory =
  | 'Food'
  | 'Transport'
  | 'Shopping'
  | 'Bills'
  | 'Health'
  | 'Fun'
  | 'Education'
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
  'Other',
];

export const CATEGORY_META: Record<ExpenseCategory, CategoryMeta> = {
  Food: {
    id: 'Food',
    label: 'Food',
    color: '#EA580C',
    darkColor: '#FB923C',
    softBg: '#FFF1E6',
    darkSoftBg: '#3A1F10',
    textColor: '#9A3412',
    darkTextColor: '#FDBA74',
  },
  Transport: {
    id: 'Transport',
    label: 'Transport',
    color: '#0284C7',
    darkColor: '#38BDF8',
    softBg: '#E6F4FC',
    darkSoftBg: '#0C2B40',
    textColor: '#075985',
    darkTextColor: '#7DD3FC',
  },
  Shopping: {
    id: 'Shopping',
    label: 'Shopping',
    color: '#9333EA',
    darkColor: '#C084FC',
    softBg: '#F4ECFD',
    darkSoftBg: '#2C1442',
    textColor: '#6B21A8',
    darkTextColor: '#D8B4FE',
  },
  Bills: {
    id: 'Bills',
    label: 'Bills',
    color: '#C2185B',
    darkColor: '#F472B6',
    softBg: '#FCE8F1',
    darkSoftBg: '#3D1027',
    textColor: '#9D174D',
    darkTextColor: '#F9A8D4',
  },
  Health: {
    id: 'Health',
    label: 'Health',
    color: '#15803D',
    darkColor: '#4ADE80',
    softBg: '#E8F7EE',
    darkSoftBg: '#0E2E1C',
    textColor: '#166534',
    darkTextColor: '#86EFAC',
  },
  Fun: {
    id: 'Fun',
    label: 'Fun',
    color: '#CA8A04',
    darkColor: '#FACC15',
    softBg: '#FEF7DB',
    darkSoftBg: '#362908',
    textColor: '#854D0E',
    darkTextColor: '#FDE047',
  },
  Education: {
    id: 'Education',
    label: 'Education',
    color: '#3949AB',
    darkColor: '#818CF8',
    softBg: '#EAEBFD',
    darkSoftBg: '#171E47',
    textColor: '#283593',
    darkTextColor: '#A5B4FC',
  },
  Other: {
    id: 'Other',
    label: 'Other',
    color: '#475569',
    darkColor: '#94A3B8',
    softBg: '#EEF2F6',
    darkSoftBg: '#1E293B',
    textColor: '#334155',
    darkTextColor: '#CBD5E1',
  },
};
