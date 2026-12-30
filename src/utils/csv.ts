import { CATEGORIES, CATEGORY_META, type Expense, type ExpenseCategory } from '../types/expense';

function escapeCsvCell(value: string): string {
  const needsQuotes = /[",\n\r]/.test(value);
  const escaped = value.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

/**
 * Generates an RFC 4180 CSV string for backup/export.
 */
export function expensesToCSV(expenses: Expense[]): string {
  const header = 'date,category,amount,note';
  const sorted = [...expenses].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.createdAt - a.createdAt;
  });
  const rows = sorted.map((e) =>
    [e.date, e.category, e.amount.toFixed(2).replace(/\.00$/, ''), escapeCsvCell(e.note || '')].join(',')
  );
  return [header, ...rows].join('\n');
}

export const SAMPLE_CSV_FILENAME = 'rupeeflow-sample.csv';

/** Generates a sample CSV template matching the import format. */
export function buildSampleExpensesCSV(): string {
  return [
    'date,amount,category,note',
    '2026-12-01,120,Food,Lunch',
    '2026-12-02,40,Transport,Auto fare',
    '2026-12-03,850,Bills,Internet bill',
  ].join('\n');
}

/** Triggers a browser download of the CSV backup file. */
export function downloadCSV(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Parses one CSV line handling quoted cells and escaped double quotes. */
function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeCategory(raw: string): ExpenseCategory {
  const normalized = raw.trim().toLowerCase();
  const match = CATEGORIES.find(
    (c) =>
      c.toLowerCase() === normalized ||
      CATEGORY_META[c].label.toLowerCase() === normalized
  );
  return match ?? 'Other';
}

function isValidISODate(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export interface CsvImportResult {
  expenses: Expense[];
  skipped: number;
}

/** Parses an imported CSV file into validated Expense records. */
export function parseExpensesCSV(csvText: string): CsvImportResult {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { expenses: [], skipped: 0 };

  const firstCells = parseCsvLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstCells.includes('date') && (firstCells.includes('amount') || firstCells.includes('category'));

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const dateIdx = hasHeader ? Math.max(0, firstCells.indexOf('date')) : 0;
  const catIdx = hasHeader ? Math.max(0, firstCells.indexOf('category')) : 1;
  const amtIdx = hasHeader ? Math.max(0, firstCells.indexOf('amount')) : 2;
  const noteIdx = hasHeader ? firstCells.indexOf('note') : 3;

  const expenses: Expense[] = [];
  let skipped = 0;
  const now = Date.now();

  dataLines.forEach((line, idx) => {
    const cells = parseCsvLine(line);
    const rawDate = (cells[dateIdx] || '').trim();
    const rawAmount = (cells[amtIdx] || '').replace(/[₹,\s]/g, '');
    const amount = Number(rawAmount);

    if (!isValidISODate(rawDate) || !Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
      skipped++;
      return;
    }

    const category = normalizeCategory(cells[catIdx] || 'Other');
    const note = (noteIdx >= 0 ? (cells[noteIdx] || '').trim() : '').slice(0, 120);

    expenses.push({
      id: `imp_${now}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      date: rawDate,
      category,
      amount: Math.round(amount * 100) / 100,
      note,
      createdAt: now - idx,
    });
  });

  return { expenses, skipped };
}
