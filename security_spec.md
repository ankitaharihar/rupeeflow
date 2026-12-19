# RupeeFlow Firestore Security Specification

## 1. Data Invariants
1. **Strict Owner Isolation**:
   - User profiles live at `/users/{userId}` with strictly `email`, `displayName`, `createdAt`, `lastLoginAt`. Only the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) may `get`, `create`, or `update` their own profile; `list` and `delete` are denied to isolate PII.
   - `email` must match `request.auth.token.email`, `displayName` must be `<= 100` chars, `createdAt` is set once via `request.time` and immutable, and `lastLoginAt` must equal `request.time`.
   - Every expense lives at `/users/{userId}/expenses/{expenseId}`. Only the signed-in, email-verified user whose `request.auth.uid == userId` may `get`, `list`, `create`, `update`, or `delete` documents under their own `userId` path.
2. **Default-Deny Everything Else**: All other paths, collections, and subcollections are denied by default.
3. **Closed Schema (Anti-Shadow-Field)**: An `Expense` document must contain *exactly* the 5 keys `amount`, `category`, `note`, `date`, and `createdAt`. No extra/ghost fields are allowed on create or update.
4. **Type & Boundary Integrity**:
   - `amount`: `number`, finite (`> 0 && <= 100000000`).
   - `category`: `string`, one of `Food`, `Transport`, `Shopping`, `Bills`, `Health`, `Fun`, `Education`, `Other`.
   - `note`: `string`, `size() <= 120`.
   - `date`: `string`, `size() == 10`, matching `^\d{4}-\d{2}-\d{2}$`.
   - `createdAt`: Firestore `timestamp`.
5. **Temporal Integrity & Immutability**:
   - On `create`: `createdAt == request.time` (must use `serverTimestamp()`).
   - On `update`: `createdAt == existing().createdAt` and `affectedKeys().hasOnly(['amount', 'category', 'note', 'date'])`.
6. **Path ID Hardening**: Single-document operations (`get`, `create`, `update`, `delete`) require `isValidId(userId)` and `isValidId(expenseId)` (`^[a-zA-Z0-9_\-]+$`, length `<= 128`).
7. **Verified Identity**: Write operations and private reads require `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Be Denied)
1. **Unauthenticated read/list** on `/users/alice/expenses`.
2. **Cross-user read/list**: User `bob` reads or lists `/users/alice/expenses`.
3. **Cross-user write/delete**: User `bob` creates, updates, or deletes `/users/alice/expenses/exp_1`.
4. **Unverified email spoofing**: Authenticated user `alice` with `email_verified: false` creates or reads `/users/alice/expenses/exp_1`.
5. **Shadow/ghost field on create**: `{ amount: 150, category: "Food", note: "Chai", date: "2026-12-19", createdAt: SERVER_TIME, isAdmin: true }`.
6. **Missing required field on create**: `{ amount: 150, category: "Food", date: "2026-12-19", createdAt: SERVER_TIME }` (missing `note`).
7. **Invalid category enum**: `{ amount: 150, category: "Crypto", note: "", date: "2026-12-19", createdAt: SERVER_TIME }`.
8. **Negative or zero or extreme amount**: `{ amount: -50, category: "Food", note: "", date: "2026-12-19", createdAt: SERVER_TIME }` or `amount: 100000001`.
9. **Oversized note (Denial of Wallet)**: `{ amount: 150, category: "Food", note: "a".repeat(121), date: "2026-12-19", createdAt: SERVER_TIME }`.
10. **Malformed date format**: `{ amount: 150, category: "Food", note: "", date: "19-12-2026", createdAt: SERVER_TIME }`.
11. **Spoofed or mutated `createdAt`**: Client supplies a past timestamp on `create` (`!= request.time`), or changes `createdAt` during `update`.
12. **Poisoned document ID or outside-path write**: Creating `/users/alice/expenses/${"x".repeat(150)}`, `/users/alice/expenses/bad$id`, or writing to `/expenses/exp_1` or `/users/alice`.
