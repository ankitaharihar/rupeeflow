import { auth } from '../firebase';
import type { ExpenseCategory } from '../types/expense';
import { getTodayISO } from './dates';

export const NOT_SPENDING_SMS_MESSAGE = "This doesn't look like a spending SMS";
export const MAX_SMS_INPUT_LENGTH = 1500;

export interface ParsedSmsExpense {
  amount: number;
  type: 'debit';
  merchant: string;
  category: ExpenseCategory;
  date: string;
}

export type ParseSmsResponse =
  | { valid: true; data: ParsedSmsExpense }
  | { valid: false; message: string; notSpending?: boolean };

/**
 * Masks bank account numbers, card digits, and long reference numbers so they
 * are never displayed unmasked or sent raw to the parser.
 */
export function maskSensitiveNumbers(input: string): string {
  let masked = input.replace(
    /\b(a\/c|ac|acct|account|card)\s*(?:no\.?|number|ending(?:\s+with)?|in)?\s*[:\-]?\s*[x*]*([0-9x*]{3,20})\b/gi,
    (_match, label: string, rawDigits: string) => {
      const digitsOnly = rawDigits.replace(/\D/g, '');
      const tail = digitsOnly.length >= 4 ? digitsOnly.slice(-4) : digitsOnly;
      return `${label} ${tail ? `XXXX${tail}` : 'XXXX'}`;
    }
  );
  masked = masked.replace(/\b\d{8,18}\b/g, (digits) => `XXXX${digits.slice(-4)}`);
  return masked;
}

/**
 * Sends pasted/shared SMS text to the authenticated server-side Gemini endpoint
 * with the signed-in user's Firebase ID token. Never stores or caches raw SMS text.
 */
export async function parseBankSms(rawText: string): Promise<ParseSmsResponse> {
  const cleaned = maskSensitiveNumbers(rawText.trim());
  if (!cleaned) {
    return { valid: false, message: 'Please paste a bank or UPI SMS first.' };
  }
  if (cleaned.length > MAX_SMS_INPUT_LENGTH) {
    return {
      valid: false,
      message: 'That text is too long. Please paste a single transaction SMS.',
    };
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    return {
      valid: false,
      message: 'Please sign in with Google to use SMS parsing.',
    };
  }

  let idToken: string;
  try {
    idToken = await currentUser.getIdToken();
  } catch {
    return {
      valid: false,
      message: 'Could not verify your sign-in session. Please sign in again.',
    };
  }

  let response: Response;
  try {
    response = await fetch('/api/parse-sms', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        text: cleaned,
        today: getTodayISO(),
      }),
    });
  } catch {
    return {
      valid: false,
      message: 'Could not reach the parser. Check your internet connection and try again.',
    };
  }

  let payload: Record<string, unknown> | null = null;
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errMsg =
      typeof payload?.error === 'string'
        ? payload.error
        : response.status === 401
        ? 'Please sign in with Google to use SMS parsing.'
        : 'Could not parse that SMS right now. Please try again.';
    return { valid: false, message: errMsg };
  }

  if (payload?.valid !== true) {
    const msg =
      typeof payload?.message === 'string' ? payload.message : NOT_SPENDING_SMS_MESSAGE;
    return { valid: false, message: msg, notSpending: true };
  }

  const amount = Number(payload.amount);
  const date = typeof payload.date === 'string' ? payload.date : getTodayISO();
  const merchant =
    typeof payload.merchant === 'string' ? maskSensitiveNumbers(payload.merchant.trim()) : '';
  const category = (
    typeof payload.category === 'string' ? payload.category : 'Other'
  ) as ExpenseCategory;

  if (!Number.isFinite(amount) || amount <= 0 || payload.type !== 'debit') {
    return { valid: false, message: NOT_SPENDING_SMS_MESSAGE, notSpending: true };
  }

  return {
    valid: true,
    data: {
      amount: Math.round(amount * 100) / 100,
      type: 'debit',
      merchant,
      category,
      date,
    },
  };
}
