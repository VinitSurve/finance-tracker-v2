# Finance Tracker 2.0 — System Architecture

## 1. Real Money Accounts vs Payment Channels
Finance Tracker 2.0 tracks exactly three real financial accounts:
1. **Bank Account** (`slug = 'bank'`) — Accessed via **Google Pay / UPI** (`payment_methods`) and bank transfer. Google Pay is strictly modeled as a payment channel, never as a synthetic wallet balance.
2. **Physical Wallet** (`slug = 'wallet'`) — Cash carried on hand.
3. **Piggy Bank** (`slug = 'piggy_bank'`) — Cash stored at home.

Combined opening snapshot: `₹2,498.84 + ₹281.00 + ₹2,600.00 = ₹5,379.84` (recorded as `OPENING_BALANCE`, never as income or expense).

## 2. Double-Entry Immutable Ledger
Every posted transaction creates at least two balanced `ledger_entries` rows (`SUM(delta_amount) = 0.00`) enforced at the database level by `assert_transaction_balanced(uuid)`:
- `ACCOUNT` entries adjust `accounts.current_balance` atomically inside `SECURITY INVOKER` RPCs (`app.ledger_rpc = '1'`).
- Classification offset scopes (`OPENING_EQUITY`, `INCOME`, `PERSONAL_EXPENSE`, `FAMILY_CONTRIBUTION`, `FAMILY_FUNDED_EXPENSE`, `FRIEND_RECEIVABLE`, `DEBT_WRITEOFF`, `TRANSFER_CLEARING`, `BALANCE_ADJUSTMENT`) ensure:
  - Internal transfers and Cash-to-UPI exchanges never inflate income or expenses.
  - Family-funded purchases are separated from personal spending and linked across time via `funding_allocations`.
  - Shared expenses split personal spending (`PERSONAL_EXPENSE`) from friend receivables (`FRIEND_RECEIVABLE`).
  - Friend repayments reduce `FRIEND_RECEIVABLE` and never count as new `INCOME`.
  - Debt write-offs (`DEBT_WRITEOFF`) reduce `FRIEND_RECEIVABLE` without affecting any cash/bank account.
  - Refunds offset `PERSONAL_EXPENSE` or `FAMILY_FUNDED_EXPENSE` rather than counting as unrelated income.
  - `ledger_entries` and `audit_events` are protected by `BEFORE UPDATE OR DELETE` immutability triggers; corrections create `REVERSAL` transactions.

## 3. Security & Channel Enforcement
- **Supabase RLS**: Owner-isolated policies (`user_id = auth.uid()`) across all 22 tables; zero access for `anon`.
- **Server-only secrets**: `SUPABASE_SECRET_KEY` and `GROQ_API_KEY` exist only in server-side `.env`/`.env.local` and are never exposed to browser bundles or Android `BuildConfig`/resources.
- **Mobile PWA Read-Only Enforcement**: Enforced both in Next.js API middleware (`requireAuth({ writable: true })`) and in PostgreSQL RLS/RPCs (`is_write_allowed_channel()` / `assert_write_allowed()`). Mobile browser/PWA sessions receive `403` on mutations, while the native Android Companion authenticates via user JWT + `FinanceTrackerAndroid/` User-Agent + `x-ft-client-channel: android-companion`.
- **Optional Groq AI**: `/api/insights` sends only aggregated, anonymized category/monthly totals—never raw SMS, bank identifiers, account numbers, or UPI references.
