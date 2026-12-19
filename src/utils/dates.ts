import type { PeriodTab } from '../types/expense';

/** Returns YYYY-MM-DD in local timezone */
export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parses YYYY-MM-DD safely as local midnight */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function getTodayISO(): string {
  return toISODate(new Date());
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  return next;
}

export function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

/** Start of week (Monday) in local timezone */
export function startOfWeek(date: Date): Date {
  const day = date.getDay(); // 0=Sun, 1=Mon
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(date, diff);
}

export interface DateRange {
  start: Date;
  end: Date;
  startISO: string;
  endISO: string;
  daysInRange: number;
  label: string;
  previousLabel: string;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function getPeriodRange(period: PeriodTab, offset: number, baseDate: Date = new Date()): DateRange {
  if (period === 'Today') {
    const start = addDays(baseDate, offset);
    const iso = toISODate(start);
    let label = `${start.getDate()} ${MONTH_SHORT[start.getMonth()]} ${start.getFullYear()}`;
    if (offset === 0) label = `Today · ${start.getDate()} ${MONTH_SHORT[start.getMonth()]}`;
    if (offset === -1) label = `Yesterday · ${start.getDate()} ${MONTH_SHORT[start.getMonth()]}`;
    return {
      start,
      end: start,
      startISO: iso,
      endISO: iso,
      daysInRange: 1,
      label,
      previousLabel: 'vs prev day',
    };
  }

  if (period === 'Week') {
    const monday = addDays(startOfWeek(baseDate), offset * 7);
    const sunday = addDays(monday, 6);
    const sameMonth = monday.getMonth() === sunday.getMonth();
    const sameYear = monday.getFullYear() === sunday.getFullYear();
    const label = sameMonth
      ? `${monday.getDate()} – ${sunday.getDate()} ${MONTH_SHORT[sunday.getMonth()]} ${sunday.getFullYear()}`
      : sameYear
      ? `${monday.getDate()} ${MONTH_SHORT[monday.getMonth()]} – ${sunday.getDate()} ${MONTH_SHORT[sunday.getMonth()]} ${sunday.getFullYear()}`
      : `${monday.getDate()} ${MONTH_SHORT[monday.getMonth()]} ${monday.getFullYear()} – ${sunday.getDate()} ${MONTH_SHORT[sunday.getMonth()]} ${sunday.getFullYear()}`;

    return {
      start: monday,
      end: sunday,
      startISO: toISODate(monday),
      endISO: toISODate(sunday),
      daysInRange: 7,
      label,
      previousLabel: 'vs last week',
    };
  }

  if (period === 'Month') {
    const start = new Date(baseDate.getFullYear(), baseDate.getMonth() + offset, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    return {
      start,
      end,
      startISO: toISODate(start),
      endISO: toISODate(end),
      daysInRange: end.getDate(),
      label: `${MONTH_LONG[start.getMonth()]} ${start.getFullYear()}`,
      previousLabel: 'vs last month',
    };
  }

  // Year
  const year = baseDate.getFullYear() + offset;
  const start = new Date(year, 0, 1);
  const end = new Date(year, 11, 31);
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return {
    start,
    end,
    startISO: toISODate(start),
    endISO: toISODate(end),
    daysInRange: isLeap ? 366 : 365,
    label: String(year),
    previousLabel: 'vs last year',
  };
}

/** Formats effective elapsed days for a realistic daily average when viewing the current active period */
export function getElapsedDaysForAverage(range: DateRange, period: PeriodTab, offset: number): number {
  if (period === 'Today') return 1;
  if (offset < 0) return range.daysInRange;
  if (offset > 0) return range.daysInRange;
  const today = new Date();
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diffMs = todayMid.getTime() - range.start.getTime();
  const elapsed = Math.floor(diffMs / 86400000) + 1;
  return Math.max(1, Math.min(range.daysInRange, elapsed));
}

export function formatDayGroupLabel(iso: string): string {
  const todayISO = getTodayISO();
  const yesterdayISO = toISODate(addDays(new Date(), -1));
  const date = parseISODate(iso);
  const base = `${DAY_SHORT[date.getDay()]}, ${date.getDate()} ${MONTH_SHORT[date.getMonth()]}`;
  if (iso === todayISO) return `Today · ${date.getDate()} ${MONTH_SHORT[date.getMonth()]}`;
  if (iso === yesterdayISO) return `Yesterday · ${date.getDate()} ${MONTH_SHORT[date.getMonth()]}`;
  const currentYear = new Date().getFullYear();
  return date.getFullYear() === currentYear ? base : `${base} ${date.getFullYear()}`;
}

export function formatShortDate(iso: string): string {
  const d = parseISODate(iso);
  return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

export function getMonthShortName(monthIndex: number): string {
  return MONTH_SHORT[monthIndex] ?? '';
}

export function getDayShortName(date: Date): string {
  return DAY_SHORT[date.getDay()];
}
