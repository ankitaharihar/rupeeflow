import type { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';

const MAX_DISPLAY_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;

/**
 * Creates or updates users/{userId} on sign-in so the account appears in
 * Firestore's Database view while keeping createdAt immutable.
 */
export async function upsertUserProfile(user: User): Promise<void> {
  if (!user.email) return;

  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const email = user.email.trim().slice(0, MAX_EMAIL_LENGTH);
  const displayName = (user.displayName ?? '').trim().slice(0, MAX_DISPLAY_NAME_LENGTH);

  let exists = false;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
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
}
