-- Finance Tracker 2.0 — Initial Schema
-- PostgreSQL 17 / Supabase
-- All monetary columns use NUMERIC(14,2). Never use floating point for money.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. User profiles
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT 'Owner',
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  opening_balance_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Financial accounts (Bank Account, Physical Wallet, Piggy Bank)
CREATE TABLE public.accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL CHECK (slug IN ('bank', 'wallet', 'piggy_bank')),
  account_type TEXT NOT NULL CHECK (account_type IN ('BANK', 'CASH_WALLET', 'PIGGY_BANK')),
  institution TEXT,
  account_suffix TEXT,
  opening_balance NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  current_balance NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, slug)
);

CREATE INDEX idx_accounts_user_id ON public.accounts(user_id);

CREATE TRIGGER trg_accounts_updated_at
  BEFORE UPDATE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Payment methods / channels (Google Pay / UPI is a channel on Bank Account, NOT a separate account)
CREATE TABLE public.payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  channel_type TEXT NOT NULL CHECK (channel_type IN ('UPI', 'CASH', 'PIGGY_CASH', 'BANK_TRANSFER')),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, name)
);

CREATE INDEX idx_payment_methods_user_id ON public.payment_methods(user_id);

-- 4. People (Mother, Father, Brother, custom family/other contacts)
CREATE TABLE public.people (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  relationship TEXT NOT NULL CHECK (relationship IN ('MOTHER', 'FATHER', 'BROTHER', 'FAMILY', 'OTHER')),
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, name)
);

CREATE INDEX idx_people_user_id ON public.people(user_id);

CREATE TRIGGER trg_people_updated_at
  BEFORE UPDATE ON public.people
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Categories
CREATE TABLE public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('EXPENSE', 'INCOME', 'BOTH')),
  icon TEXT NOT NULL DEFAULT 'tag',
  color TEXT NOT NULL DEFAULT '#64748b',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, name)
);

CREATE INDEX idx_categories_user_id ON public.categories(user_id);

-- 6. Friends
CREATE TABLE public.friends (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT,
  upi_vpa TEXT,
  notes TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, name)
);

CREATE INDEX idx_friends_user_id ON public.friends(user_id);
CREATE INDEX idx_friends_user_vpa ON public.friends(user_id, LOWER(upi_vpa)) WHERE upi_vpa IS NOT NULL;

CREATE TRIGGER trg_friends_updated_at
  BEFORE UPDATE ON public.friends
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Transaction groups (links multi-step events like family funding + purchase or multi-leg cash-UPI exchanges)
CREATE TABLE public.transaction_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  group_type TEXT NOT NULL CHECK (group_type IN ('FAMILY_FUNDED_CYCLE', 'CASH_UPI_EXCHANGE', 'SHARED_BILL', 'REVERSAL_PAIR', 'REPAYMENT_BATCH')),
  title TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_transaction_groups_user_id ON public.transaction_groups(user_id);

-- 8. Transactions
CREATE TABLE public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  transaction_group_id UUID REFERENCES public.transaction_groups(id) ON DELETE SET NULL,
  txn_type TEXT NOT NULL CHECK (txn_type IN (
    'INCOME',
    'EXPENSE',
    'INTERNAL_TRANSFER',
    'FUNDED_PURCHASE',
    'CASH_UPI_EXCHANGE',
    'SHARED_EXPENSE',
    'FRIEND_REPAYMENT',
    'REFUND',
    'REVERSAL',
    'OPENING_BALANCE',
    'BALANCE_ADJUSTMENT',
    'DEBT_WRITEOFF'
  )),
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED', 'REVERSED', 'VOID')),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_date DATE NOT NULL DEFAULT ((NOW() AT TIME ZONE 'Asia/Kolkata')::DATE),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  personal_expense_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (personal_expense_amount >= 0),
  family_funded_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (family_funded_amount >= 0),
  receivable_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (receivable_amount >= 0),
  description TEXT NOT NULL,
  merchant TEXT,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  account_id UUID REFERENCES public.accounts(id) ON DELETE RESTRICT,
  counterparty_account_id UUID REFERENCES public.accounts(id) ON DELETE RESTRICT,
  payment_method_id UUID REFERENCES public.payment_methods(id) ON DELETE SET NULL,
  funded_by_person_id UUID REFERENCES public.people(id) ON DELETE SET NULL,
  related_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  reversed_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source_type IN ('MANUAL', 'ANDROID_SMS', 'RECONCILIATION', 'RECURRING_CONFIRMED', 'SYSTEM')),
  idempotency_key TEXT,
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, idempotency_key)
);

CREATE INDEX idx_transactions_user_occurred ON public.transactions(user_id, occurred_at DESC);
CREATE INDEX idx_transactions_user_effective_date ON public.transactions(user_id, effective_date DESC);
CREATE INDEX idx_transactions_user_type ON public.transactions(user_id, txn_type);
CREATE INDEX idx_transactions_user_account ON public.transactions(user_id, account_id);
CREATE INDEX idx_transactions_user_person ON public.transactions(user_id, funded_by_person_id) WHERE funded_by_person_id IS NOT NULL;

CREATE TRIGGER trg_transactions_updated_at
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. Immutable balanced ledger entries
CREATE TABLE public.ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE RESTRICT,
  account_id UUID REFERENCES public.accounts(id) ON DELETE RESTRICT,
  entry_scope TEXT NOT NULL CHECK (entry_scope IN (
    'ACCOUNT',
    'OPENING_EQUITY',
    'INCOME',
    'PERSONAL_EXPENSE',
    'FAMILY_CONTRIBUTION',
    'FAMILY_FUNDED_EXPENSE',
    'FRIEND_RECEIVABLE',
    'DEBT_WRITEOFF',
    'TRANSFER_CLEARING',
    'BALANCE_ADJUSTMENT'
  )),
  direction TEXT NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
  delta_amount NUMERIC(14,2) NOT NULL CHECK (delta_amount <> 0),
  person_id UUID REFERENCES public.people(id) ON DELETE SET NULL,
  friend_id UUID REFERENCES public.friends(id) ON DELETE SET NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_account_scope_requires_account CHECK (
    (entry_scope = 'ACCOUNT' AND account_id IS NOT NULL) OR
    (entry_scope <> 'ACCOUNT')
  )
);

CREATE INDEX idx_ledger_user_account ON public.ledger_entries(user_id, account_id, occurred_at DESC);
CREATE INDEX idx_ledger_transaction_id ON public.ledger_entries(transaction_id);
CREATE INDEX idx_ledger_user_scope ON public.ledger_entries(user_id, entry_scope, occurred_at DESC);
CREATE INDEX idx_ledger_user_friend ON public.ledger_entries(user_id, friend_id) WHERE friend_id IS NOT NULL;

-- 10. Funding allocations (links family contributions to purchases across time)
CREATE TABLE public.funding_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE RESTRICT,
  contribution_transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE RESTRICT,
  purchase_transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE RESTRICT,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_funding_allocations_user ON public.funding_allocations(user_id, person_id);
CREATE INDEX idx_funding_allocations_contrib ON public.funding_allocations(contribution_transaction_id);
CREATE INDEX idx_funding_allocations_purchase ON public.funding_allocations(purchase_transaction_id);

-- 11. Shared expenses & splits
CREATE TABLE public.shared_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  transaction_id UUID NOT NULL UNIQUE REFERENCES public.transactions(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  total_amount NUMERIC(14,2) NOT NULL CHECK (total_amount > 0),
  user_share_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (user_share_amount >= 0),
  split_method TEXT NOT NULL CHECK (split_method IN ('EQUAL', 'CUSTOM', 'PERCENTAGE', 'ITEMIZED')),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_shared_expenses_user ON public.shared_expenses(user_id, occurred_at DESC);

CREATE TABLE public.expense_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shared_expense_id UUID NOT NULL REFERENCES public.shared_expenses(id) ON DELETE CASCADE,
  friend_id UUID NOT NULL REFERENCES public.friends(id) ON DELETE RESTRICT,
  owed_amount NUMERIC(14,2) NOT NULL CHECK (owed_amount > 0),
  paid_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (paid_amount >= 0),
  written_off_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (written_off_amount >= 0),
  status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID', 'PARTIAL', 'SETTLED', 'WRITTEN_OFF', 'REVERSED')),
  item_details JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_split_settled_bound CHECK (paid_amount + written_off_amount <= owed_amount)
);

CREATE INDEX idx_expense_splits_user_friend ON public.expense_splits(user_id, friend_id, status);
CREATE INDEX idx_expense_splits_shared ON public.expense_splits(shared_expense_id);

CREATE TRIGGER trg_expense_splits_updated_at
  BEFORE UPDATE ON public.expense_splits
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 12. Friend repayments & bill allocations
CREATE TABLE public.friend_repayments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  friend_id UUID NOT NULL REFERENCES public.friends(id) ON DELETE RESTRICT,
  transaction_id UUID NOT NULL UNIQUE REFERENCES public.transactions(id) ON DELETE RESTRICT,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  payment_method_id UUID REFERENCES public.payment_methods(id) ON DELETE SET NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_friend_repayments_user_friend ON public.friend_repayments(user_id, friend_id, received_at DESC);

CREATE TABLE public.repayment_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  repayment_id UUID NOT NULL REFERENCES public.friend_repayments(id) ON DELETE CASCADE,
  expense_split_id UUID NOT NULL REFERENCES public.expense_splits(id) ON DELETE RESTRICT,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_repayment_allocations_repayment ON public.repayment_allocations(repayment_id);
CREATE INDEX idx_repayment_allocations_split ON public.repayment_allocations(expense_split_id);

-- 13. Bank SMS Events (minimal normalized data, redacted preview, strict deduplication)
CREATE TABLE public.bank_sms_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('CREDIT', 'DEBIT', 'UNKNOWN')),
  amount NUMERIC(14,2),
  account_suffix TEXT,
  bank_code TEXT,
  upi_ref TEXT,
  counterparty_vpa TEXT,
  merchant TEXT,
  balance_after NUMERIC(14,2),
  tx_mode TEXT,
  occurred_at TIMESTAMPTZ,
  parse_status TEXT NOT NULL CHECK (parse_status IN (
    'PENDING_CONFIRMATION',
    'CONFIRMED',
    'IGNORED',
    'DUPLICATE',
    'FAILED_TXN',
    'OTP_REJECTED',
    'PROMO_REJECTED',
    'BALANCE_ONLY_REJECTED',
    'UNKNOWN_FORMAT'
  )),
  dedupe_key TEXT NOT NULL,
  fallback_fingerprint TEXT NOT NULL,
  redacted_preview TEXT,
  matched_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  suggested_friend_id UUID REFERENCES public.friends(id) ON DELETE SET NULL,
  suggested_refund_txn_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  source_device TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, dedupe_key),
  UNIQUE (user_id, fallback_fingerprint)
);

CREATE INDEX idx_bank_sms_events_user_status ON public.bank_sms_events(user_id, parse_status, created_at DESC);

CREATE TRIGGER trg_bank_sms_events_updated_at
  BEFORE UPDATE ON public.bank_sms_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 14. Daily reconciliation sessions & items
CREATE TABLE public.reconciliation_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reconcile_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED')),
  made_other_payments TEXT CHECK (made_other_payments IN ('YES', 'NO', 'NOT_SURE')),
  cash_repayment_received BOOLEAN NOT NULL DEFAULT FALSE,
  family_transfer_occurred BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, reconcile_date)
);

CREATE INDEX idx_reconciliation_sessions_user ON public.reconciliation_sessions(user_id, reconcile_date DESC);

CREATE TRIGGER trg_reconciliation_sessions_updated_at
  BEFORE UPDATE ON public.reconciliation_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.reconciliation_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.reconciliation_sessions(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  expected_balance NUMERIC(14,2) NOT NULL,
  actual_balance NUMERIC(14,2) NOT NULL,
  variance_amount NUMERIC(14,2) NOT NULL,
  adjustment_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, account_id)
);

-- 15. Budgets
CREATE TABLE public.budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category_id UUID REFERENCES public.categories(id) ON DELETE CASCADE,
  period_type TEXT NOT NULL CHECK (period_type IN ('WEEKLY', 'MONTHLY')),
  limit_amount NUMERIC(14,2) NOT NULL CHECK (limit_amount > 0),
  warning_threshold_pct INTEGER NOT NULL DEFAULT 80 CHECK (warning_threshold_pct BETWEEN 1 AND 100),
  start_date DATE NOT NULL DEFAULT ((NOW() AT TIME ZONE 'Asia/Kolkata')::DATE),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_budgets_user ON public.budgets(user_id, is_active);

CREATE TRIGGER trg_budgets_updated_at
  BEFORE UPDATE ON public.budgets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 16. Recurring payments (creates pending reminders/suggestions, NEVER unverified bank transactions)
CREATE TABLE public.recurring_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  txn_type TEXT NOT NULL CHECK (txn_type IN ('EXPENSE', 'INCOME')),
  kind TEXT NOT NULL CHECK (kind IN ('SUBSCRIPTION', 'EMI', 'BILL', 'SALARY', 'OTHER')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  frequency TEXT NOT NULL CHECK (frequency IN ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY')),
  next_due_date DATE NOT NULL,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  payment_method_id UUID REFERENCES public.payment_methods(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_reminded_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_recurring_payments_user_due ON public.recurring_payments(user_id, is_active, next_due_date);

CREATE TRIGGER trg_recurring_payments_updated_at
  BEFORE UPDATE ON public.recurring_payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 17. Financial goals
CREATE TABLE public.financial_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  target_amount NUMERIC(14,2) NOT NULL CHECK (target_amount > 0),
  current_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00 CHECK (current_amount >= 0),
  target_date DATE,
  linked_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'PAUSED')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_financial_goals_user ON public.financial_goals(user_id);

CREATE TRIGGER trg_financial_goals_updated_at
  BEFORE UPDATE ON public.financial_goals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 18. Notification preferences
CREATE TABLE public.notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  daily_reconciliation_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  reconciliation_hour INTEGER NOT NULL DEFAULT 20 CHECK (reconciliation_hour BETWEEN 0 AND 23),
  reconciliation_minute INTEGER NOT NULL DEFAULT 15 CHECK (reconciliation_minute BETWEEN 0 AND 59),
  sms_auto_prompt_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  budget_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  recurring_reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_notification_preferences_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 19. Audit events (append-only)
CREATE TABLE public.audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_source TEXT NOT NULL CHECK (actor_source IN ('WEB', 'ANDROID', 'SYSTEM', 'API')),
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_events_user_created ON public.audit_events(user_id, created_at DESC);
