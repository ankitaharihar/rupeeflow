import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  ClipboardPaste,
  Delete,
  Loader2,
  MessageSquareText,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  CATEGORY_META,
  type Expense,
  type ExpenseCategory,
} from '../types/expense';
import { addDays, getTodayISO, toISODate } from '../utils/dates';
import { formatINR } from '../utils/format';
import {
  MAX_SMS_INPUT_LENGTH,
  maskSensitiveNumbers,
  parseBankSms,
} from '../utils/sms';
import { MAX_AMOUNT, MAX_NOTE_LENGTH } from '../services/expenses';
import { getUserFriendlyFirestoreError } from '../firebase';
import { CategoryIcon } from './CategoryIcon';

interface ExpenseFormSheetProps {
  isOpen: boolean;
  editingExpense: Expense | null;
  initialSharedSms?: string | null;
  onConsumeSharedSms?: () => void;
  isDark: boolean;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    amount: number;
    category: ExpenseCategory;
    note: string;
    date: string;
  }) => Promise<void>;
  onDelete?: (expense: Expense) => Promise<void>;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const;

function sanitizeAmountInput(next: string): string {
  const cleaned = next.replace(/[^0-9.]/g, '');
  const dotIdx = cleaned.indexOf('.');
  const normalized =
    dotIdx >= 0
      ? cleaned.slice(0, dotIdx + 1) + cleaned.slice(dotIdx + 1).replace(/\./g, '')
      : cleaned;

  const [intPartRaw, decPart] = normalized.split('.');
  const intPart = intPartRaw.replace(/^0+(?=\d)/, '').slice(0, 8);
  if (decPart !== undefined) {
    return `${intPart || '0'}.${decPart.slice(0, 2)}`;
  }
  return intPart;
}

export function ExpenseFormSheet({
  isOpen,
  editingExpense,
  initialSharedSms,
  onConsumeSharedSms,
  isDark,
  onClose,
  onSave,
  onDelete,
}: ExpenseFormSheetProps) {
  const [rawAmount, setRawAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Food');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [keypadOpen, setKeypadOpen] = useState(false);

  // SMS parsing state (held strictly in memory; cleared on close/parse)
  const [smsOpen, setSmsOpen] = useState(false);
  const [smsText, setSmsText] = useState('');
  const [smsParsing, setSmsParsing] = useState(false);
  const [smsError, setSmsError] = useState('');
  const [prefilledFromSms, setPrefilledFromSms] = useState(false);

  const amountInputRef = useRef<HTMLInputElement>(null);
  const backdropPointerDownRef = useRef(false);
  const autoParsedSmsRef = useRef<string | null>(null);

  const runSmsParse = useCallback(async (textToParse: string) => {
    const masked = maskSensitiveNumbers(textToParse.trim());
    if (!masked) {
      setSmsError('Please paste a bank or UPI SMS first.');
      return;
    }

    setSmsError('');
    setSmsParsing(true);
    setPrefilledFromSms(false);
    try {
      const result = await parseBankSms(masked);
      if (!result.valid) {
        setSmsError(result.message);
        return;
      }

      setRawAmount(String(result.data.amount));
      setCategory(result.data.category);
      setNote(result.data.merchant.slice(0, MAX_NOTE_LENGTH));
      setDate(result.data.date);
      setError('');
      setSaveError('');
      setKeypadOpen(false);
      setSmsText('');
      setSmsError('');
      setSmsOpen(false);
      setPrefilledFromSms(true);
    } finally {
      setSmsParsing(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setSmsText('');
      setSmsError('');
      setSmsOpen(false);
      setSmsParsing(false);
      setPrefilledFromSms(false);
      autoParsedSmsRef.current = null;
      return;
    }
    if (editingExpense) {
      setRawAmount(String(editingExpense.amount));
      setCategory(editingExpense.category);
      setNote(editingExpense.note);
      setDate(editingExpense.date);
      setSmsOpen(false);
      setSmsText('');
      setSmsError('');
      setPrefilledFromSms(false);
    } else {
      setRawAmount('');
      setCategory('Food');
      setNote('');
      setDate(getTodayISO());
      setPrefilledFromSms(false);
    }
    setError('');
    setSaveError('');
    setSaving(false);
    setKeypadOpen(false);
    backdropPointerDownRef.current = false;
  }, [isOpen, editingExpense]);

  // Handle SMS shared into RupeeFlow via PWA share_target
  useEffect(() => {
    if (!isOpen || editingExpense || !initialSharedSms) return;
    if (autoParsedSmsRef.current === initialSharedSms) return;
    autoParsedSmsRef.current = initialSharedSms;

    const masked = maskSensitiveNumbers(initialSharedSms.trim()).slice(0, MAX_SMS_INPUT_LENGTH);
    onConsumeSharedSms?.();
    if (!masked) return;

    setSmsOpen(true);
    setSmsText(masked);
    setSmsError('');
    void runSmsParse(masked);
  }, [isOpen, editingExpense, initialSharedSms, onConsumeSharedSms, runSmsParse]);

  const appendKey = useCallback((key: string) => {
    setError('');
    setRawAmount((prev) => {
      if (key === 'back') return prev.slice(0, -1);
      if (key === '.') {
        if (prev.includes('.')) return prev;
        return prev === '' ? '0.' : `${prev}.`;
      }
      return sanitizeAmountInput(prev + key);
    });
  }, []);

  const parsedAmount = Number(rawAmount);
  const canSave = Number.isFinite(parsedAmount) && parsedAmount > 0 && Boolean(date);
  const todayISO = getTodayISO();
  const yesterdayISO = toISODate(addDays(new Date(), -1));

  const openAmountKeypad = () => {
    setKeypadOpen(true);
    setError('');
    amountInputRef.current?.focus();
  };

  const handleSubmit = useCallback(async () => {
    if (saving) return;
    const amountNum = Number(rawAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setError('Enter an amount greater than ₹0');
      setKeypadOpen(true);
      amountInputRef.current?.focus();
      return;
    }
    if (amountNum > MAX_AMOUNT) {
      setError('Amount cannot exceed ₹10,00,00,000');
      setKeypadOpen(true);
      amountInputRef.current?.focus();
      return;
    }
    if (!date) {
      setError('Pick a date for this expense');
      return;
    }
    setError('');
    setSaveError('');
    setSaving(true);
    try {
      await onSave({
        id: editingExpense?.id,
        amount: Math.round(amountNum * 100) / 100,
        category,
        note: note.trim().slice(0, MAX_NOTE_LENGTH),
        date,
      });
      onClose();
    } catch (err) {
      setSaveError(
        getUserFriendlyFirestoreError(
          err,
          'Could not save expense. Please check your connection and try again.'
        )
      );
    } finally {
      setSaving(false);
    }
  }, [saving, rawAmount, date, editingExpense, category, note, onSave, onClose]);

  const handleDelete = useCallback(async () => {
    if (!editingExpense || !onDelete || saving) return;
    setSaveError('');
    setSaving(true);
    try {
      await onDelete(editingExpense);
      onClose();
    } catch (err) {
      setSaveError(
        getUserFriendlyFirestoreError(err, 'Could not delete expense. Please try again.')
      );
    } finally {
      setSaving(false);
    }
  }, [editingExpense, onDelete, saving, onClose]);

  const handlePasteClipboard = async () => {
    setSmsError('');
    if (!navigator.clipboard?.readText) {
      setSmsError('Long-press the box above and tap Paste.');
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setSmsError('Your clipboard is empty.');
        return;
      }
      setSmsText(maskSensitiveNumbers(text.trim()).slice(0, MAX_SMS_INPUT_LENGTH));
    } catch {
      setSmsError('Long-press the box above and tap Paste.');
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !smsParsing) {
        if (smsOpen) {
          setSmsOpen(false);
          setSmsText('');
          setSmsError('');
        } else if (keypadOpen) {
          setKeypadOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, keypadOpen, smsOpen, saving, smsParsing, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px]"
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (!saving && backdropPointerDownRef.current && e.target === e.currentTarget) {
          onClose();
        }
        backdropPointerDownRef.current = false;
      }}
      role="dialog"
      aria-modal="true"
      aria-label={editingExpense ? 'Edit expense' : 'Add expense'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[440px] max-h-[94vh] flex flex-col rounded-t-[26px] sm:rounded-[26px] bg-white dark:bg-[#151D30] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden animate-sheet-up sm:animate-modal-fade"
      >
        {/* Drag handle (mobile) */}
        <div className="sm:hidden flex justify-center pt-2 pb-0.5 shrink-0">
          <div className="w-9 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
        </div>

        {/* Sheet Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
            {editingExpense ? 'Edit expense' : 'Add expense'}
          </h2>
          <div className="flex items-center gap-1">
            {editingExpense && onDelete && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                aria-label="Delete expense"
                className="w-10 h-10 flex items-center justify-center rounded-full text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label="Close"
              className="w-10 h-10 flex items-center justify-center rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto slim-scroll px-4 sm:px-5 py-4 space-y-4">
          {/* Paste bank SMS button / inline parser (add mode only) */}
          {!editingExpense && !smsOpen && !keypadOpen && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  setSmsOpen(true);
                  setSmsError('');
                  setKeypadOpen(false);
                }}
                className="w-full h-11 rounded-2xl bg-[#E8F0FE] dark:bg-blue-950/50 hover:bg-[#D9E7FD] dark:hover:bg-blue-950/80 border border-[#153E75]/15 dark:border-blue-400/20 text-[#153E75] dark:text-blue-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <MessageSquareText className="w-4 h-4 shrink-0" />
                <span>Paste bank SMS</span>
              </button>
              {prefilledFromSms && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 px-3 py-2 flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <p className="text-xs font-medium text-emerald-800 dark:text-emerald-200">
                    Filled from SMS — please review and tap Save.
                  </p>
                </div>
              )}
            </div>
          )}

          {smsOpen && !editingExpense ? (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 p-3.5 space-y-3 animate-modal-fade">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="bank-sms-input"
                  className="text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  Paste bank or UPI SMS
                </label>
                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  disabled={smsParsing}
                  className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-[#153E75] dark:text-blue-300 flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Paste</span>
                </button>
              </div>

              <textarea
                id="bank-sms-input"
                rows={4}
                value={smsText}
                onChange={(e) => {
                  setSmsError('');
                  setSmsText(maskSensitiveNumbers(e.target.value));
                }}
                maxLength={MAX_SMS_INPUT_LENGTH}
                disabled={smsParsing}
                placeholder="e.g., Rs.450.00 debited from A/c XXXX1234 to Swiggy on 19-12-26."
                className="w-full rounded-xl bg-white dark:bg-[#151D30] border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#153E75] dark:focus:ring-blue-400 resize-none disabled:opacity-60"
              />

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Raw SMS text is never saved. Account numbers are masked automatically.
              </p>

              {smsError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-900/60 px-3 py-2 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <p className="text-xs leading-relaxed text-red-700 dark:text-red-300">
                    {smsError}
                  </p>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSmsOpen(false);
                    setSmsText('');
                    setSmsError('');
                  }}
                  disabled={smsParsing}
                  className="h-11 px-4 rounded-full text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void runSmsParse(smsText)}
                  disabled={smsParsing || !smsText.trim()}
                  className="flex-1 h-11 rounded-full bg-[#153E75] hover:bg-[#10305B] dark:bg-blue-500 dark:hover:bg-blue-400 text-white dark:text-slate-950 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {smsParsing && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{smsParsing ? 'Reading SMS...' : 'Extract expense'}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Clickable Amount Box — opens the number keypad right on click */}
              <div>
                <div
                  onClick={openAmountKeypad}
                  className={`rounded-2xl bg-slate-50 dark:bg-slate-900/70 px-4 py-3 flex items-center gap-2 border transition-colors cursor-pointer ${
                keypadOpen
                  ? 'border-[#153E75] dark:border-blue-400 ring-2 ring-[#153E75]/20 dark:ring-blue-400/25'
                  : 'border-slate-200 dark:border-slate-700 hover:border-[#153E75]/60 dark:hover:border-blue-400/60'
              }`}
            >
              <span className="text-2xl font-semibold text-[#153E75] dark:text-blue-300 shrink-0 select-none">
                ₹
              </span>
              <input
                ref={amountInputRef}
                type="text"
                inputMode="none"
                autoComplete="off"
                value={rawAmount}
                onFocus={() => {
                  setKeypadOpen(true);
                  setError('');
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  openAmountKeypad();
                }}
                onChange={(e) => {
                  setError('');
                  setRawAmount(sanitizeAmountInput(e.target.value));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (canSave) {
                      handleSubmit();
                    } else {
                      setKeypadOpen(true);
                    }
                  }
                }}
                placeholder="0"
                aria-label="Amount in Rupees"
                className="w-full min-w-0 bg-transparent text-3xl sm:text-4xl leading-tight font-bold tabular-nums tracking-tight text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:outline-none cursor-pointer"
              />
              {rawAmount && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setRawAmount('');
                    openAmountKeypad();
                  }}
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-2.5 h-8 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex items-center justify-between px-1 mt-1.5 min-h-[16px]">
              {error ? (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  {error}
                </p>
              ) : parsedAmount >= 1000 ? (
                <p className="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                  {formatINR(parsedAmount)}
                </p>
              ) : (
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  {keypadOpen ? 'Tap numbers to enter amount' : 'Tap ₹ box to enter amount'}
                </p>
              )}
            </div>
          </div>

          {/* Pop-up Number Keypad — appears right after clicking the ₹ amount box */}
          {keypadOpen ? (
            <div
              className="rounded-2xl bg-slate-100/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-2.5 space-y-2 animate-modal-fade"
              role="group"
              aria-label="Amount keypad"
            >
              <div className="grid grid-cols-3 gap-2">
                {KEYPAD_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => appendKey(key)}
                    aria-label={
                      key === 'back' ? 'Backspace' : key === '.' ? 'Decimal point' : key
                    }
                    className="h-12 rounded-xl bg-white dark:bg-[#1E293B] hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-[0.96] flex items-center justify-center text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100 shadow-xs transition-all cursor-pointer select-none"
                  >
                    {key === 'back' ? <Delete className="w-5 h-5" /> : key}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setKeypadOpen(false)}
                className="w-full h-10 rounded-xl bg-[#153E75] hover:bg-[#10305B] dark:bg-blue-500 dark:hover:bg-blue-400 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Done</span>
              </button>
            </div>
          ) : (
            <>
              {/* Category Colored Chips */}
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  Category
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {CATEGORIES.map((cat) => {
                    const meta = CATEGORY_META[cat];
                    const isSelected = category === cat;
                    const activeBg = isDark ? meta.darkColor : meta.color;
                    const softBg = isDark ? meta.darkSoftBg : meta.softBg;
                    const textCol = isDark ? meta.darkTextColor : meta.textColor;

                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2.5 min-h-[56px] text-[11px] sm:text-xs font-semibold transition-all cursor-pointer active:scale-[0.97] ${
                          isSelected ? 'shadow-sm' : ''
                        }`}
                        style={
                          isSelected
                            ? {
                                backgroundColor: activeBg,
                                color: isDark ? '#0B1120' : '#FFFFFF',
                                boxShadow: `0 2px 8px ${activeBg}45`,
                              }
                            : {
                                backgroundColor: softBg,
                                color: textCol,
                              }
                        }
                      >
                        <CategoryIcon category={cat} className="w-[18px] h-[18px]" />
                        <span className="truncate max-w-full">{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Note Input */}
              <div>
                <label
                  htmlFor="expense-note-input"
                  className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  Note (optional)
                </label>
                <input
                  id="expense-note-input"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSubmit();
                    }
                  }}
                  placeholder="e.g., Lunch with friends, metro recharge"
                  maxLength={120}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#153E75] dark:focus:ring-blue-400"
                />
              </div>

              {/* Date Selector */}
              <div>
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Date
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDate(todayISO)}
                    className={`h-11 px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      date === todayISO
                        ? 'bg-[#153E75] text-white dark:bg-blue-500 dark:text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => setDate(yesterdayISO)}
                    className={`h-11 px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      date === yesterdayISO
                        ? 'bg-[#153E75] text-white dark:bg-blue-500 dark:text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    Yesterday
                  </button>
                  <input
                    type="date"
                    value={date}
                    max={todayISO}
                    onChange={(e) => setDate(e.target.value)}
                    aria-label="Choose expense date"
                    className="flex-1 min-w-0 h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#153E75] dark:focus:ring-blue-400"
                  />
                </div>
              </div>
            </>
          )}
            </>
          )}
        </div>

        {/* Sticky Footer Save Button */}
        {!smsOpen && (
          <div className="px-4 sm:px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-[#151D30] shrink-0 space-y-2.5">
            {saveError && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-900/60 px-3 py-2 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <p className="text-xs leading-relaxed text-red-700 dark:text-red-300 break-words">
                  {saveError}
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving}
              className={`w-full h-12 rounded-full text-sm font-semibold transition-all active:scale-[0.98] cursor-pointer shadow-md flex items-center justify-center gap-2 disabled:opacity-75 disabled:cursor-not-allowed ${
                canSave
                  ? 'bg-[#C2185B] hover:bg-[#AD1457] text-white shadow-[#C2185B]/25'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shadow-none'
              }`}
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {saving
                  ? editingExpense
                    ? 'Saving changes...'
                    : 'Saving expense...'
                  : editingExpense
                  ? 'Save changes'
                  : 'Save expense'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
