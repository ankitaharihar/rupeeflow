import type { User } from 'firebase/auth';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';

const MAX_DISPLAY_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
export const MAX_MONTHLY_BUDGET = 10_000_000;

function normalizeMonthlyBudget(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(MAX_MONTHLY_BUDGET, Math.round(num * 100) / 100);
}

/**
 * Creates or updates users/{userId} on sign-in so the account appears in
 * Firestore's Database view while keeping createdAt immutable.
 * Returns the saved monthlyBudget (0 if unset) without an extra read.
 */
export async function upsertUserProfile(user: User): Promise<{ monthlyBudget: number }> {
  if (!user.email) return { monthlyBudget: 0 };

  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const email = user.email.trim().slice(0, MAX_EMAIL_LENGTH);
  const displayName = (user.displayName ?? '').trim().slice(0, MAX_DISPLAY_NAME_LENGTH);

  let exists = false;
  let monthlyBudget = 0;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
    if (exists) {
      monthlyBudget = normalizeMonthlyBudget(snap.data()?.monthlyBudget);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!exists) {
    try {
      await setDoc(ref, {
        email,
        displayName,
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, {
        email,
        displayName,
        lastLoginAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return { monthlyBudget };
}

/**
 * Saves the user's monthly spending budget on users/{userId}.
 * Passing 0 clears the budget (treated as no budget set).
 */
export async function updateMonthlyBudget(userId: string, amount: number): Promise<number> {
  const path = `users/${userId}`;
  const rounded = Math.round(Number(amount) * 100) / 100;
  if (!Number.isFinite(rounded) || rounded < 0 || rounded > MAX_MONTHLY_BUDGET) {
    throw new Error('Monthly budget must be between ₹0 and ₹1,00,00,000.');
  }

  try {
    await updateDoc(doc(db, 'users', userId), {
      monthlyBudget: rounded,
    });
    return rounded;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Permanently deletes the user's profile document at users/{userId}.
 * Called only after all expenses under users/{userId}/expenses have been removed.
 */
export async function deleteUserProfile(userId: string): Promise<void> {
  const path = `users/${userId}`;
  try {
    await deleteDoc(doc(db, 'users', userId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
