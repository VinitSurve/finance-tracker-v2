-- Finance Tracker 2.0 — Atomic Double-Entry Accounting RPC Functions

-- Internal helper: check balanced ledger invariant for a transaction
CREATE OR REPLACE FUNCTION public.assert_transaction_balanced(p_transaction_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_sum NUMERIC(14,2);
  v_count INTEGER;
BEGIN
  SELECT COALESCE(SUM(delta_amount), 0.00), COUNT(*)
  INTO v_sum, v_count
  FROM public.ledger_entries
  WHERE transaction_id = p_transaction_id;

  IF v_count < 2 THEN
    RAISE EXCEPTION 'Transaction % must have at least 2 ledger entries (found %)', p_transaction_id, v_count;
  END IF;

  IF v_sum <> 0.00 THEN
    RAISE EXCEPTION 'Transaction % ledger entries are unbalanced (sum = %)', p_transaction_id, v_sum;
  END IF;
END;
$$;

-- Internal helper: write audit log safely (never store secrets)
CREATE OR REPLACE FUNCTION public.log_audit_event(
  p_user_id UUID,
  p_actor_source TEXT,
  p_event_type TEXT,
  p_entity_type TEXT,
  p_entity_id UUID,
  p_summary TEXT,
  p_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO public.audit_events (
    user_id, actor_source, event_type, entity_type, entity_id, summary, metadata
  ) VALUES (
    p_user_id, p_actor_source, p_event_type, p_entity_type, p_entity_id, p_summary, COALESCE(p_metadata, '{}'::JSONB)
  );
END;
$$;

-- 1. Initialize onboarding with exact opening balances
CREATE OR REPLACE FUNCTION public.rpc_initialize_onboarding(
  p_opening_date DATE DEFAULT ((NOW() AT TIME ZONE 'Asia/Kolkata')::DATE),
  p_bank_balance NUMERIC DEFAULT 2498.84,
  p_wallet_balance NUMERIC DEFAULT 281.00,
  p_piggy_balance NUMERIC DEFAULT 2600.00,
  p_display_name TEXT DEFAULT NULL,
  p_actor_source TEXT DEFAULT 'WEB'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_already_done BOOLEAN;
  v_bank_id UUID;
  v_wallet_id UUID;
  v_piggy_id UUID;
  v_txn_id UUID;
  v_occurred_at TIMESTAMPTZ;
  v_item RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  PERFORM public.assert_write_allowed();
  PERFORM set_config('app.ledger_rpc', '1', true);

  IF p_bank_balance < 0 OR p_wallet_balance < 0 OR p_piggy_balance < 0 THEN
    RAISE EXCEPTION 'Opening balances cannot be negative' USING ERRCODE = '22023';
  END IF;

  SELECT onboarding_completed INTO v_already_done
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF COALESCE(v_already_done, FALSE) OR EXISTS (SELECT 1 FROM public.accounts WHERE user_id = v_uid) THEN
    RAISE EXCEPTION 'Onboarding has already been completed for this account' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.profiles (id, display_name, onboarding_completed, opening_balance_date)
  VALUES (
    v_uid,
    COALESCE(NULLIF(TRIM(p_display_name), ''), 'Owner'),
    TRUE,
    p_opening_date
  )
  ON CONFLICT (id) DO UPDATE SET
    display_name = COALESCE(NULLIF(TRIM(p_display_name), ''), public.profiles.display_name),
    onboarding_completed = TRUE,
    opening_balance_date = p_opening_date;

  INSERT INTO public.notification_preferences (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  -- Create the 3 real money accounts (GPay/UPI is NOT a separate account)
  INSERT INTO public.accounts (user_id, name, slug, account_type, institution, account_suffix, opening_balance, current_balance)
  VALUES (v_uid, 'Bank Account', 'bank', 'BANK', 'JKSBL / JSBL', '0139', p_bank_balance, 0.00)
  RETURNING id INTO v_bank_id;

  INSERT INTO public.accounts (user_id, name, slug, account_type, institution, account_suffix, opening_balance, current_balance)
  VALUES (v_uid, 'Physical Wallet', 'wallet', 'CASH_WALLET', 'Cash in Hand', NULL, p_wallet_balance, 0.00)
  RETURNING id INTO v_wallet_id;

  INSERT INTO public.accounts (user_id, name, slug, account_type, institution, account_suffix, opening_balance, current_balance)
  VALUES (v_uid, 'Piggy Bank', 'piggy_bank', 'PIGGY_BANK', 'Home Cash Savings', NULL, p_piggy_balance, 0.00)
  RETURNING id INTO v_piggy_id;

  -- Payment methods / channels
  INSERT INTO public.payment_methods (user_id, account_id, name, channel_type, is_default)
  VALUES
    (v_uid, v_bank_id, 'Google Pay / UPI', 'UPI', TRUE),
    (v_uid, v_bank_id, 'Bank Transfer', 'BANK_TRANSFER', FALSE),
    (v_uid, v_wallet_id, 'Cash', 'CASH', TRUE),
    (v_uid, v_piggy_id, 'Piggy Bank Cash', 'PIGGY_CASH', TRUE);

  -- Default family contacts
  INSERT INTO public.people (user_id, name, relationship, is_system)
  VALUES
    (v_uid, 'Mother', 'MOTHER', TRUE),
    (v_uid, 'Father', 'FATHER', TRUE),
    (v_uid, 'Brother', 'BROTHER', TRUE)
  ON CONFLICT (user_id, name) DO NOTHING;

  -- Default categories
  INSERT INTO public.categories (user_id, name, kind, icon, color, is_system)
  VALUES
    (v_uid, 'Food', 'EXPENSE', 'utensils', '#f97316', TRUE),
    (v_uid, 'Groceries', 'EXPENSE', 'shopping-basket', '#22c55e', TRUE),
    (v_uid, 'Transport', 'EXPENSE', 'bus', '#3b82f6', TRUE),
    (v_uid, 'Shopping', 'EXPENSE', 'shopping-bag', '#a855f7', TRUE),
    (v_uid, 'Bills', 'EXPENSE', 'receipt', '#ef4444', TRUE),
    (v_uid, 'Medical', 'EXPENSE', 'heart-pulse', '#ec4899', TRUE),
    (v_uid, 'Entertainment', 'EXPENSE', 'film', '#eab308', TRUE),
    (v_uid, 'Transfer', 'BOTH', 'arrow-left-right', '#06b6d4', TRUE),
    (v_uid, 'Shared Purchase', 'EXPENSE', 'users', '#6366f1', TRUE),
    (v_uid, 'Other', 'BOTH', 'circle-dot', '#64748b', TRUE),
    (v_uid, 'Salary / Income', 'INCOME', 'wallet', '#10b981', TRUE),
    (v_uid, 'Refund', 'INCOME', 'rotate-ccw', '#14b8a6', TRUE)
  ON CONFLICT (user_id, name) DO NOTHING;

  v_occurred_at := (p_opening_date::TIMESTAMP + TIME '00:00:00') AT TIME ZONE 'Asia/Kolkata';

  -- Post opening balance snapshots into the ledger
  FOR v_item IN
    SELECT v_bank_id AS acct_id, 'Bank Account' AS acct_name, p_bank_balance AS bal, 'opening-bank-' || p_opening_date::TEXT AS idem
    UNION ALL
    SELECT v_wallet_id, 'Physical Wallet', p_wallet_balance, 'opening-wallet-' || p_opening_date::TEXT
    UNION ALL
    SELECT v_piggy_id, 'Piggy Bank', p_piggy_balance, 'opening-piggy-' || p_opening_date::TEXT
  LOOP
    IF v_item.bal > 0 THEN
      INSERT INTO public.transactions (
        user_id, txn_type, status, occurred_at, effective_date, amount,
        description, account_id, source_type, idempotency_key
      ) VALUES (
        v_uid, 'OPENING_BALANCE', 'POSTED', v_occurred_at, p_opening_date, v_item.bal,
        'Opening balance snapshot: ' || v_item.acct_name, v_item.acct_id, 'SYSTEM', v_item.idem
      ) RETURNING id INTO v_txn_id;

      INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, occurred_at)
      VALUES
        (v_uid, v_txn_id, v_item.acct_id, 'ACCOUNT', 'DEBIT', v_item.bal, v_occurred_at),
        (v_uid, v_txn_id, NULL, 'OPENING_EQUITY', 'CREDIT', -v_item.bal, v_occurred_at);

      PERFORM public.assert_transaction_balanced(v_txn_id);

      UPDATE public.accounts
      SET current_balance = current_balance + v_item.bal
      WHERE id = v_item.acct_id;
    END IF;
  END LOOP;

  PERFORM public.log_audit_event(
    v_uid, p_actor_source, 'ONBOARDING_INITIALIZED', 'PROFILE', v_uid,
    'Initialized opening balances for Bank, Physical Wallet, and Piggy Bank',
    jsonb_build_object(
      'opening_date', p_opening_date,
      'total_opening_balance', p_bank_balance + p_wallet_balance + p_piggy_balance
    )
  );

  RETURN jsonb_build_object(
    'ok', TRUE,
    'bank_account_id', v_bank_id,
    'wallet_account_id', v_wallet_id,
    'piggy_bank_id', v_piggy_id,
    'total_opening_balance', p_bank_balance + p_wallet_balance + p_piggy_balance
  );
END;
$$;

-- 2. Post standard, transfer, funded-purchase, cash-upi exchange, or refund transaction
CREATE OR REPLACE FUNCTION public.rpc_post_transaction(
  p_txn_type TEXT,
  p_amount NUMERIC,
  p_account_id UUID,
  p_description TEXT,
  p_occurred_at TIMESTAMPTZ DEFAULT NOW(),
  p_counterparty_account_id UUID DEFAULT NULL,
  p_payment_method_id UUID DEFAULT NULL,
  p_category_id UUID DEFAULT NULL,
  p_merchant TEXT DEFAULT NULL,
  p_funded_by_person_id UUID DEFAULT NULL,
  p_funding_role TEXT DEFAULT NULL,          -- 'CONTRIBUTION' | 'PURCHASE' (when FUNDED_PURCHASE)
  p_linked_transaction_id UUID DEFAULT NULL, -- link contribution <-> purchase or original expense for REFUND
  p_exchange_leg TEXT DEFAULT NULL,          -- NULL (atomic both legs) | 'CASH_RECEIVED' | 'UPI_SENT'
  p_transaction_group_id UUID DEFAULT NULL,
  p_source_type TEXT DEFAULT 'MANUAL',
  p_idempotency_key TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::JSONB,
  p_actor_source TEXT DEFAULT 'WEB'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing_id UUID;
  v_txn_id UUID;
  v_eff_date DATE;
  v_personal_amt NUMERIC(14,2) := 0.00;
  v_family_amt NUMERIC(14,2) := 0.00;
  v_acct_owner UUID;
  v_cp_owner UUID;
  v_orig_txn RECORD;
  v_refund_scope TEXT := 'PERSONAL_EXPENSE';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  PERFORM public.assert_write_allowed();
  PERFORM set_config('app.ledger_rpc', '1', true);

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Transaction amount must be greater than zero' USING ERRCODE = '22023';
  END IF;

  IF p_txn_type NOT IN ('INCOME', 'EXPENSE', 'INTERNAL_TRANSFER', 'FUNDED_PURCHASE', 'CASH_UPI_EXCHANGE', 'REFUND') THEN
    RAISE EXCEPTION 'Unsupported transaction type % for rpc_post_transaction', p_txn_type USING ERRCODE = '22023';
  END IF;

  -- Idempotency check
  IF p_idempotency_key IS NOT NULL AND TRIM(p_idempotency_key) <> '' THEN
    SELECT id INTO v_existing_id
    FROM public.transactions
    WHERE user_id = v_uid AND idempotency_key = p_idempotency_key;

    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', TRUE, 'transaction_id', v_existing_id, 'idempotent_hit', TRUE);
    END IF;
  END IF;

  SELECT user_id INTO v_acct_owner FROM public.accounts WHERE id = p_account_id FOR UPDATE;
  IF v_acct_owner IS NULL OR v_acct_owner <> v_uid THEN
    RAISE EXCEPTION 'Account not found or access denied' USING ERRCODE = '42501';
  END IF;

  IF p_counterparty_account_id IS NOT NULL THEN
    IF p_counterparty_account_id = p_account_id THEN
      RAISE EXCEPTION 'Source and destination accounts cannot be identical' USING ERRCODE = '22023';
    END IF;
    SELECT user_id INTO v_cp_owner FROM public.accounts WHERE id = p_counterparty_account_id FOR UPDATE;
    IF v_cp_owner IS NULL OR v_cp_owner <> v_uid THEN
      RAISE EXCEPTION 'Counterparty account not found or access denied' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_eff_date := (p_occurred_at AT TIME ZONE 'Asia/Kolkata')::DATE;

  IF p_txn_type = 'EXPENSE' THEN
    v_personal_amt := p_amount;
  ELSIF p_txn_type = 'FUNDED_PURCHASE' AND COALESCE(p_funding_role, 'PURCHASE') = 'PURCHASE' THEN
    v_family_amt := p_amount;
  END IF;

  INSERT INTO public.transactions (
    user_id, transaction_group_id, txn_type, status, occurred_at, effective_date,
    amount, personal_expense_amount, family_funded_amount, receivable_amount,
    description, merchant, category_id, account_id, counterparty_account_id,
    payment_method_id, funded_by_person_id, related_transaction_id,
    source_type, idempotency_key, notes, metadata
  ) VALUES (
    v_uid, p_transaction_group_id, p_txn_type, 'POSTED', p_occurred_at, v_eff_date,
    p_amount, v_personal_amt, v_family_amt, 0.00,
    p_description, p_merchant, p_category_id, p_account_id, p_counterparty_account_id,
    p_payment_method_id, p_funded_by_person_id, p_linked_transaction_id,
    p_source_type, NULLIF(TRIM(p_idempotency_key), ''), p_notes,
    COALESCE(p_metadata, '{}'::JSONB) || CASE
      WHEN p_txn_type = 'FUNDED_PURCHASE' THEN jsonb_build_object('funding_role', COALESCE(p_funding_role, 'PURCHASE'))
      WHEN p_txn_type = 'CASH_UPI_EXCHANGE' AND p_exchange_leg IS NOT NULL THEN jsonb_build_object('exchange_leg', p_exchange_leg)
      ELSE '{}'::JSONB
    END
  ) RETURNING id INTO v_txn_id;

  IF p_txn_type = 'INCOME' THEN
    INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, occurred_at)
    VALUES
      (v_uid, v_txn_id, p_account_id, 'ACCOUNT', 'DEBIT', p_amount, p_occurred_at),
      (v_uid, v_txn_id, NULL, 'INCOME', 'CREDIT', -p_amount, p_occurred_at);
    UPDATE public.accounts SET current_balance = current_balance + p_amount WHERE id = p_account_id;

  ELSIF p_txn_type = 'EXPENSE' THEN
    INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, occurred_at)
    VALUES
      (v_uid, v_txn_id, p_account_id, 'ACCOUNT', 'CREDIT', -p_amount, p_occurred_at),
      (v_uid, v_txn_id, NULL, 'PERSONAL_EXPENSE', 'DEBIT', p_amount, p_occurred_at);
    UPDATE public.accounts SET current_balance = current_balance - p_amount WHERE id = p_account_id;

  ELSIF p_txn_type = 'INTERNAL_TRANSFER' THEN
    IF p_counterparty_account_id IS NULL THEN
      RAISE EXCEPTION 'INTERNAL_TRANSFER requires counterparty_account_id (destination)' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, occurred_at)
    VALUES
      (v_uid, v_txn_id, p_account_id, 'ACCOUNT', 'CREDIT', -p_amount, p_occurred_at),
      (v_uid, v_txn_id, p_counterparty_account_id, 'ACCOUNT', 'DEBIT', p_amount, p_occurred_at);
    UPDATE public.accounts SET current_balance = current_balance - p_amount WHERE id = p_account_id;
    UPDATE public.accounts SET current_balance = current_balance + p_amount WHERE id = p_counterparty_account_id;

  ELSIF p_txn_type = 'FUNDED_PURCHASE' THEN
    IF p_funded_by_person_id IS NULL THEN
      RAISE EXCEPTION 'FUNDED_PURCHASE requires funded_by_person_id' USING ERRCODE = '22023';
    END IF;

    IF COALESCE(p_funding_role, 'PURCHASE') = 'CONTRIBUTION' THEN
      INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, person_id, occurred_at)
      VALUES
        (v_uid, v_txn_id, p_account_id, 'ACCOUNT', 'DEBIT', p_amount, p_funded_by_person_id, p_occurred_at),
        (v_uid, v_txn_id, NULL, 'FAMILY_CONTRIBUTION', 'CREDIT', -p_amount, p_funded_by_person_id, p_occurred_at);
      UPDATE public.accounts SET current_balance = current_balance + p_amount WHERE id = p_account_id;

      IF p_linked_transaction_id IS NOT NULL THEN
        INSERT INTO public.funding_allocations (user_id, person_id, contribution_transaction_id, purchase_transaction_id, amount)
        VALUES (v_uid, p_funded_by_person_id, v_txn_id, p_linked_transaction_id, p_amount);
      END IF;
    ELSE
      INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, person_id, occurred_at)
      VALUES
        (v_uid, v_txn_id, p_account_id, 'ACCOUNT', 'CREDIT', -p_amount, p_funded_by_person_id, p_occurred_at),
        (v_uid, v_txn_id, NULL, 'FAMILY_FUNDED_EXPENSE', 'DEBIT', p_amount, p_funded_by_person_id, p_occurred_at);
      UPDATE public.accounts SET current_balance = current_balance - p_amount WHERE id = p_account_id;

      IF p_linked_transaction_id IS NOT NULL THEN
        INSERT INTO public.funding_allocations (user_id, person_id, contribution_transaction_id, purchase_transaction_id, amount)
        VALUES (v_uid, p_funded_by_person_id, p_linked_transaction_id, v_txn_id, p_amount);
      END IF;
    END IF;

  ELSIF p_txn_type = 'CASH_UPI_EXCHANGE' THEN
    IF p_counterparty_account_id IS NOT NULL AND p_exchange_leg IS NULL THEN
      -- Simultaneous exchange: p_account_id receives cash (+), p_counterparty_account_id sends UPI (-)
      INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, person_id, occurred_at)
      VALUES
        (v_uid, v_txn_id, p_account_id, 'ACCOUNT', 'DEBIT', p_amount, p_funded_by_person_id, p_occurred_at),
        (v_uid, v_txn_id, p_counterparty_account_id, 'ACCOUNT', 'CREDIT', -p_amount, p_funded_by_person_id, p_occurred_at);
      UPDATE public.accounts SET current_balance = current_balance + p_amount WHERE id = p_account_id;
      UPDATE public.accounts SET current_balance = current_balance - p_amount WHERE id = p_counterparty_account_id;
    ELSIF p_exchange_leg = 'CASH_RECEIVED' THEN
      INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, person_id, occurred_at)
      VALUES
        (v_uid, v_txn_id, p_account_id, 'ACCOUNT', 'DEBIT', p_amount, p_funded_by_person_id, p_occurred_at),
        (v_uid, v_txn_id, NULL, 'TRANSFER_CLEARING', 'CREDIT', -p_amount, p_funded_by_person_id, p_occurred_at);
      UPDATE public.accounts SET current_balance = current_balance + p_amount WHERE id = p_account_id;
    ELSIF p_exchange_leg = 'UPI_SENT' THEN
      INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, person_id, occurred_at)
      VALUES
        (v_uid, v_txn_id, p_account_id, 'ACCOUNT', 'CREDIT', -p_amount, p_funded_by_person_id, p_occurred_at),
        (v_uid, v_txn_id, NULL, 'TRANSFER_CLEARING', 'DEBIT', p_amount, p_funded_by_person_id, p_occurred_at);
      UPDATE public.accounts SET current_balance = current_balance - p_amount WHERE id = p_account_id;
    ELSE
      RAISE EXCEPTION 'CASH_UPI_EXCHANGE requires counterparty_account_id or valid exchange_leg' USING ERRCODE = '22023';
    END IF;

  ELSIF p_txn_type = 'REFUND' THEN
    IF p_linked_transaction_id IS NOT NULL THEN
      SELECT * INTO v_orig_txn FROM public.transactions WHERE id = p_linked_transaction_id AND user_id = v_uid;
      IF v_orig_txn.id IS NOT NULL AND v_orig_txn.txn_type = 'FUNDED_PURCHASE' THEN
        v_refund_scope := 'FAMILY_FUNDED_EXPENSE';
      END IF;
    END IF;

    INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, occurred_at)
    VALUES
      (v_uid, v_txn_id, p_account_id, 'ACCOUNT', 'DEBIT', p_amount, p_occurred_at),
      (v_uid, v_txn_id, NULL, v_refund_scope, 'CREDIT', -p_amount, p_occurred_at);
    UPDATE public.accounts SET current_balance = current_balance + p_amount WHERE id = p_account_id;
  END IF;

  PERFORM public.assert_transaction_balanced(v_txn_id);

  PERFORM public.log_audit_event(
    v_uid, p_actor_source, 'TRANSACTION_POSTED', 'TRANSACTION', v_txn_id,
    p_txn_type || ' ₹' || p_amount::TEXT || ' — ' || p_description,
    jsonb_build_object('txn_type', p_txn_type, 'amount', p_amount, 'account_id', p_account_id)
  );

  RETURN jsonb_build_object('ok', TRUE, 'transaction_id', v_txn_id, 'idempotent_hit', FALSE);
END;
$$;

-- 3. Link an existing family contribution and purchase across time
CREATE OR REPLACE FUNCTION public.rpc_link_family_funding(
  p_person_id UUID,
  p_contribution_transaction_id UUID,
  p_purchase_transaction_id UUID,
  p_amount NUMERIC,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_alloc_id UUID;
  v_contrib RECORD;
  v_purch RECORD;
  v_already_contrib NUMERIC(14,2);
  v_already_purch NUMERIC(14,2);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_write_allowed();

  SELECT * INTO v_contrib FROM public.transactions WHERE id = p_contribution_transaction_id AND user_id = v_uid AND status = 'POSTED';
  SELECT * INTO v_purch FROM public.transactions WHERE id = p_purchase_transaction_id AND user_id = v_uid AND status = 'POSTED';

  IF v_contrib.id IS NULL OR v_purch.id IS NULL THEN
    RAISE EXCEPTION 'Contribution or purchase transaction not found' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(SUM(amount), 0.00) INTO v_already_contrib FROM public.funding_allocations WHERE contribution_transaction_id = p_contribution_transaction_id;
  SELECT COALESCE(SUM(amount), 0.00) INTO v_already_purch FROM public.funding_allocations WHERE purchase_transaction_id = p_purchase_transaction_id;

  IF p_amount <= 0 OR v_already_contrib + p_amount > v_contrib.amount OR v_already_purch + p_amount > v_purch.amount THEN
    RAISE EXCEPTION 'Allocation amount exceeds remaining unlinked amount' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.funding_allocations (user_id, person_id, contribution_transaction_id, purchase_transaction_id, amount, notes)
  VALUES (v_uid, p_person_id, p_contribution_transaction_id, p_purchase_transaction_id, p_amount, p_notes)
  RETURNING id INTO v_alloc_id;

  RETURN jsonb_build_object('ok', TRUE, 'allocation_id', v_alloc_id);
END;
$$;

-- 4. Post a shared expense with friend splits
CREATE OR REPLACE FUNCTION public.rpc_post_shared_expense(
  p_account_id UUID,
  p_total_amount NUMERIC,
  p_user_share_amount NUMERIC,
  p_split_method TEXT,
  p_title TEXT,
  p_splits JSONB,
  p_occurred_at TIMESTAMPTZ DEFAULT NOW(),
  p_payment_method_id UUID DEFAULT NULL,
  p_category_id UUID DEFAULT NULL,
  p_merchant TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_source_type TEXT DEFAULT 'MANUAL',
  p_idempotency_key TEXT DEFAULT NULL,
  p_actor_source TEXT DEFAULT 'WEB'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing_id UUID;
  v_txn_id UUID;
  v_shared_id UUID;
  v_eff_date DATE;
  v_friend_total NUMERIC(14,2) := 0.00;
  v_split JSONB;
  v_friend_id UUID;
  v_owed NUMERIC(14,2);
  v_acct_owner UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  PERFORM public.assert_write_allowed();
  PERFORM set_config('app.ledger_rpc', '1', true);

  IF p_idempotency_key IS NOT NULL AND TRIM(p_idempotency_key) <> '' THEN
    SELECT id INTO v_existing_id FROM public.transactions WHERE user_id = v_uid AND idempotency_key = p_idempotency_key;
    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', TRUE, 'transaction_id', v_existing_id, 'idempotent_hit', TRUE);
    END IF;
  END IF;

  SELECT user_id INTO v_acct_owner FROM public.accounts WHERE id = p_account_id FOR UPDATE;
  IF v_acct_owner IS NULL OR v_acct_owner <> v_uid THEN
    RAISE EXCEPTION 'Account not found or access denied' USING ERRCODE = '42501';
  END IF;

  IF p_total_amount <= 0 OR p_user_share_amount < 0 THEN
    RAISE EXCEPTION 'Invalid shared expense amounts' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(p_splits) <> 'array' OR jsonb_array_length(p_splits) = 0 THEN
    RAISE EXCEPTION 'At least one friend split is required' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(SUM((elem->>'owed_amount')::NUMERIC(14,2)), 0.00)
  INTO v_friend_total
  FROM jsonb_array_elements(p_splits) AS elem;

  IF v_friend_total <= 0 OR (p_user_share_amount + v_friend_total) <> p_total_amount THEN
    RAISE EXCEPTION 'User share (%) + friend splits (%) must equal total (%)', p_user_share_amount, v_friend_total, p_total_amount
      USING ERRCODE = '22023';
  END IF;

  v_eff_date := (p_occurred_at AT TIME ZONE 'Asia/Kolkata')::DATE;

  INSERT INTO public.transactions (
    user_id, txn_type, status, occurred_at, effective_date,
    amount, personal_expense_amount, family_funded_amount, receivable_amount,
    description, merchant, category_id, account_id, payment_method_id,
    source_type, idempotency_key, notes
  ) VALUES (
    v_uid, 'SHARED_EXPENSE', 'POSTED', p_occurred_at, v_eff_date,
    p_total_amount, p_user_share_amount, 0.00, v_friend_total,
    p_title, p_merchant, p_category_id, p_account_id, p_payment_method_id,
    p_source_type, NULLIF(TRIM(p_idempotency_key), ''), p_notes
  ) RETURNING id INTO v_txn_id;

  INSERT INTO public.shared_expenses (user_id, transaction_id, title, total_amount, user_share_amount, split_method, occurred_at, notes)
  VALUES (v_uid, v_txn_id, p_title, p_total_amount, p_user_share_amount, p_split_method, p_occurred_at, p_notes)
  RETURNING id INTO v_shared_id;

  -- Account outflow ledger leg
  INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, occurred_at)
  VALUES (v_uid, v_txn_id, p_account_id, 'ACCOUNT', 'CREDIT', -p_total_amount, p_occurred_at);

  -- User's own personal expense leg
  IF p_user_share_amount > 0 THEN
    INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, occurred_at)
    VALUES (v_uid, v_txn_id, NULL, 'PERSONAL_EXPENSE', 'DEBIT', p_user_share_amount, p_occurred_at);
  END IF;

  -- Friend split & receivable ledger legs
  FOR v_split IN SELECT * FROM jsonb_array_elements(p_splits)
  LOOP
    v_friend_id := (v_split->>'friend_id')::UUID;
    v_owed := (v_split->>'owed_amount')::NUMERIC(14,2);

    IF NOT EXISTS (SELECT 1 FROM public.friends WHERE id = v_friend_id AND user_id = v_uid) THEN
      RAISE EXCEPTION 'Friend % not found', v_friend_id USING ERRCODE = '42501';
    END IF;
    IF v_owed <= 0 THEN
      RAISE EXCEPTION 'Friend split amount must be positive' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.expense_splits (user_id, shared_expense_id, friend_id, owed_amount, item_details)
    VALUES (v_uid, v_shared_id, v_friend_id, v_owed, COALESCE(v_split->'item_details', '[]'::JSONB));

    INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, friend_id, occurred_at)
    VALUES (v_uid, v_txn_id, NULL, 'FRIEND_RECEIVABLE', 'DEBIT', v_owed, v_friend_id, p_occurred_at);
  END LOOP;

  UPDATE public.accounts SET current_balance = current_balance - p_total_amount WHERE id = p_account_id;

  PERFORM public.assert_transaction_balanced(v_txn_id);

  PERFORM public.log_audit_event(
    v_uid, p_actor_source, 'SHARED_EXPENSE_POSTED', 'SHARED_EXPENSE', v_shared_id,
    'Shared expense ' || p_title || ' ₹' || p_total_amount::TEXT || ' (User ₹' || p_user_share_amount::TEXT || ', Friends ₹' || v_friend_total::TEXT || ')',
    jsonb_build_object('transaction_id', v_txn_id, 'shared_expense_id', v_shared_id)
  );

  RETURN jsonb_build_object('ok', TRUE, 'transaction_id', v_txn_id, 'shared_expense_id', v_shared_id, 'idempotent_hit', FALSE);
END;
$$;

-- 5. Record friend repayment (supports single, partial, multi-bill manual or FIFO allocation)
CREATE OR REPLACE FUNCTION public.rpc_record_friend_repayment(
  p_friend_id UUID,
  p_account_id UUID,
  p_amount NUMERIC,
  p_received_at TIMESTAMPTZ DEFAULT NOW(),
  p_payment_method_id UUID DEFAULT NULL,
  p_allocations JSONB DEFAULT NULL, -- [{"expense_split_id":"...","amount":20.00}]
  p_notes TEXT DEFAULT NULL,
  p_source_type TEXT DEFAULT 'MANUAL',
  p_idempotency_key TEXT DEFAULT NULL,
  p_actor_source TEXT DEFAULT 'WEB'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing_id UUID;
  v_txn_id UUID;
  v_repayment_id UUID;
  v_friend_name TEXT;
  v_remaining_to_allocate NUMERIC(14,2);
  v_total_outstanding NUMERIC(14,2);
  v_alloc JSONB;
  v_split RECORD;
  v_alloc_amt NUMERIC(14,2);
  v_eff_date DATE;
  v_acct_owner UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  PERFORM public.assert_write_allowed();
  PERFORM set_config('app.ledger_rpc', '1', true);

  IF p_idempotency_key IS NOT NULL AND TRIM(p_idempotency_key) <> '' THEN
    SELECT id INTO v_existing_id FROM public.transactions WHERE user_id = v_uid AND idempotency_key = p_idempotency_key;
    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', TRUE, 'transaction_id', v_existing_id, 'idempotent_hit', TRUE);
    END IF;
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Repayment amount must be positive' USING ERRCODE = '22023';
  END IF;

  SELECT name INTO v_friend_name FROM public.friends WHERE id = p_friend_id AND user_id = v_uid;
  IF v_friend_name IS NULL THEN
    RAISE EXCEPTION 'Friend not found' USING ERRCODE = '42501';
  END IF;

  SELECT user_id INTO v_acct_owner FROM public.accounts WHERE id = p_account_id FOR UPDATE;
  IF v_acct_owner IS NULL OR v_acct_owner <> v_uid THEN
    RAISE EXCEPTION 'Account not found or access denied' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(SUM(owed_amount - paid_amount - written_off_amount), 0.00)
  INTO v_total_outstanding
  FROM public.expense_splits
  WHERE user_id = v_uid AND friend_id = p_friend_id AND status IN ('UNPAID', 'PARTIAL');

  IF p_amount > v_total_outstanding THEN
    RAISE EXCEPTION 'Repayment ₹% exceeds outstanding balance ₹% for %', p_amount, v_total_outstanding, v_friend_name
      USING ERRCODE = '22023';
  END IF;

  v_eff_date := (p_received_at AT TIME ZONE 'Asia/Kolkata')::DATE;

  INSERT INTO public.transactions (
    user_id, txn_type, status, occurred_at, effective_date, amount,
    description, account_id, payment_method_id, source_type, idempotency_key, notes
  ) VALUES (
    v_uid, 'FRIEND_REPAYMENT', 'POSTED', p_received_at, v_eff_date, p_amount,
    'Repayment from ' || v_friend_name, p_account_id, p_payment_method_id,
    p_source_type, NULLIF(TRIM(p_idempotency_key), ''), p_notes
  ) RETURNING id INTO v_txn_id;

  INSERT INTO public.friend_repayments (user_id, friend_id, transaction_id, account_id, payment_method_id, amount, received_at, notes)
  VALUES (v_uid, p_friend_id, v_txn_id, p_account_id, p_payment_method_id, p_amount, p_received_at, p_notes)
  RETURNING id INTO v_repayment_id;

  v_remaining_to_allocate := p_amount;

  -- Manual allocations first (if provided)
  IF p_allocations IS NOT NULL AND jsonb_typeof(p_allocations) = 'array' AND jsonb_array_length(p_allocations) > 0 THEN
    FOR v_alloc IN SELECT * FROM jsonb_array_elements(p_allocations)
    LOOP
      v_alloc_amt := (v_alloc->>'amount')::NUMERIC(14,2);
      IF v_alloc_amt <= 0 THEN
        RAISE EXCEPTION 'Allocation amount must be positive' USING ERRCODE = '22023';
      END IF;
      IF v_alloc_amt > v_remaining_to_allocate THEN
        RAISE EXCEPTION 'Manual allocations exceed repayment amount' USING ERRCODE = '22023';
      END IF;

      SELECT * INTO v_split
      FROM public.expense_splits
      WHERE id = (v_alloc->>'expense_split_id')::UUID AND user_id = v_uid AND friend_id = p_friend_id AND status IN ('UNPAID', 'PARTIAL')
      FOR UPDATE;

      IF v_split.id IS NULL THEN
        RAISE EXCEPTION 'Expense split not found or already settled' USING ERRCODE = '22023';
      END IF;

      IF v_alloc_amt > (v_split.owed_amount - v_split.paid_amount - v_split.written_off_amount) THEN
        RAISE EXCEPTION 'Allocation ₹% exceeds remaining split balance', v_alloc_amt USING ERRCODE = '22023';
      END IF;

      INSERT INTO public.repayment_allocations (user_id, repayment_id, expense_split_id, amount)
      VALUES (v_uid, v_repayment_id, v_split.id, v_alloc_amt);

      UPDATE public.expense_splits
      SET
        paid_amount = paid_amount + v_alloc_amt,
        status = CASE
          WHEN (paid_amount + v_alloc_amt + written_off_amount) >= owed_amount THEN 'SETTLED'
          ELSE 'PARTIAL'
        END
      WHERE id = v_split.id;

      v_remaining_to_allocate := v_remaining_to_allocate - v_alloc_amt;
    END LOOP;
  END IF;

  -- Auto-allocate any remaining repayment FIFO (oldest bills first)
  IF v_remaining_to_allocate > 0 THEN
    FOR v_split IN
      SELECT es.*
      FROM public.expense_splits es
      JOIN public.shared_expenses se ON se.id = es.shared_expense_id
      WHERE es.user_id = v_uid AND es.friend_id = p_friend_id AND es.status IN ('UNPAID', 'PARTIAL')
      ORDER BY se.occurred_at ASC, es.created_at ASC
      FOR UPDATE OF es
    LOOP
      EXIT WHEN v_remaining_to_allocate <= 0;
      v_alloc_amt := LEAST(v_remaining_to_allocate, v_split.owed_amount - v_split.paid_amount - v_split.written_off_amount);
      IF v_alloc_amt > 0 THEN
        INSERT INTO public.repayment_allocations (user_id, repayment_id, expense_split_id, amount)
        VALUES (v_uid, v_repayment_id, v_split.id, v_alloc_amt);

        UPDATE public.expense_splits
        SET
          paid_amount = paid_amount + v_alloc_amt,
          status = CASE
            WHEN (paid_amount + v_alloc_amt + written_off_amount) >= owed_amount THEN 'SETTLED'
            ELSE 'PARTIAL'
          END
        WHERE id = v_split.id;

        v_remaining_to_allocate := v_remaining_to_allocate - v_alloc_amt;
      END IF;
    END LOOP;
  END IF;

  IF v_remaining_to_allocate <> 0 THEN
    RAISE EXCEPTION 'Unallocated repayment remainder: ₹%', v_remaining_to_allocate;
  END IF;

  -- Ledger entries: Account +, Friend Receivable - (NEVER counted as income)
  INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, friend_id, occurred_at)
  VALUES
    (v_uid, v_txn_id, p_account_id, 'ACCOUNT', 'DEBIT', p_amount, p_friend_id, p_received_at),
    (v_uid, v_txn_id, NULL, 'FRIEND_RECEIVABLE', 'CREDIT', -p_amount, p_friend_id, p_received_at);

  UPDATE public.accounts SET current_balance = current_balance + p_amount WHERE id = p_account_id;

  PERFORM public.assert_transaction_balanced(v_txn_id);

  PERFORM public.log_audit_event(
    v_uid, p_actor_source, 'FRIEND_REPAYMENT_RECORDED', 'FRIEND_REPAYMENT', v_repayment_id,
    'Recorded ₹' || p_amount::TEXT || ' repayment from ' || v_friend_name,
    jsonb_build_object('friend_id', p_friend_id, 'transaction_id', v_txn_id)
  );

  RETURN jsonb_build_object('ok', TRUE, 'transaction_id', v_txn_id, 'repayment_id', v_repayment_id, 'idempotent_hit', FALSE);
END;
$$;

-- 6. Write off forgiven friend debt (never counted as received money)
CREATE OR REPLACE FUNCTION public.rpc_writeoff_friend_debt(
  p_friend_id UUID,
  p_amount NUMERIC,
  p_expense_split_id UUID DEFAULT NULL,
  p_reason TEXT DEFAULT 'Debt forgiven',
  p_idempotency_key TEXT DEFAULT NULL,
  p_actor_source TEXT DEFAULT 'WEB'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing_id UUID;
  v_txn_id UUID;
  v_friend_name TEXT;
  v_total_outstanding NUMERIC(14,2);
  v_remaining NUMERIC(14,2);
  v_split RECORD;
  v_wo_amt NUMERIC(14,2);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  PERFORM public.assert_write_allowed();
  PERFORM set_config('app.ledger_rpc', '1', true);

  IF p_idempotency_key IS NOT NULL AND TRIM(p_idempotency_key) <> '' THEN
    SELECT id INTO v_existing_id FROM public.transactions WHERE user_id = v_uid AND idempotency_key = p_idempotency_key;
    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', TRUE, 'transaction_id', v_existing_id, 'idempotent_hit', TRUE);
    END IF;
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Write-off amount must be positive' USING ERRCODE = '22023';
  END IF;

  SELECT name INTO v_friend_name FROM public.friends WHERE id = p_friend_id AND user_id = v_uid;
  IF v_friend_name IS NULL THEN
    RAISE EXCEPTION 'Friend not found' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(SUM(owed_amount - paid_amount - written_off_amount), 0.00)
  INTO v_total_outstanding
  FROM public.expense_splits
  WHERE user_id = v_uid AND friend_id = p_friend_id AND status IN ('UNPAID', 'PARTIAL')
    AND (p_expense_split_id IS NULL OR id = p_expense_split_id);

  IF p_amount > v_total_outstanding THEN
    RAISE EXCEPTION 'Write-off ₹% exceeds outstanding balance ₹%', p_amount, v_total_outstanding USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.transactions (
    user_id, txn_type, status, occurred_at, effective_date, amount,
    description, source_type, idempotency_key, notes
  ) VALUES (
    v_uid, 'DEBT_WRITEOFF', 'POSTED', NOW(), (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE, p_amount,
    'Debt write-off for ' || v_friend_name || ': ' || COALESCE(p_reason, 'Forgiven'),
    'MANUAL', NULLIF(TRIM(p_idempotency_key), ''), p_reason
  ) RETURNING id INTO v_txn_id;

  v_remaining := p_amount;
  FOR v_split IN
    SELECT es.*
    FROM public.expense_splits es
    JOIN public.shared_expenses se ON se.id = es.shared_expense_id
    WHERE es.user_id = v_uid AND es.friend_id = p_friend_id AND es.status IN ('UNPAID', 'PARTIAL')
      AND (p_expense_split_id IS NULL OR es.id = p_expense_split_id)
    ORDER BY se.occurred_at ASC, es.created_at ASC
    FOR UPDATE OF es
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_wo_amt := LEAST(v_remaining, v_split.owed_amount - v_split.paid_amount - v_split.written_off_amount);
    IF v_wo_amt > 0 THEN
      UPDATE public.expense_splits
      SET
        written_off_amount = written_off_amount + v_wo_amt,
        status = CASE
          WHEN (paid_amount + written_off_amount + v_wo_amt) >= owed_amount THEN
            CASE WHEN paid_amount = 0 THEN 'WRITTEN_OFF' ELSE 'SETTLED' END
          ELSE 'PARTIAL'
        END
      WHERE id = v_split.id;

      v_remaining := v_remaining - v_wo_amt;
    END IF;
  END LOOP;

  INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, friend_id, occurred_at)
  VALUES
    (v_uid, v_txn_id, NULL, 'DEBT_WRITEOFF', 'DEBIT', p_amount, p_friend_id, NOW()),
    (v_uid, v_txn_id, NULL, 'FRIEND_RECEIVABLE', 'CREDIT', -p_amount, p_friend_id, NOW());

  PERFORM public.assert_transaction_balanced(v_txn_id);

  PERFORM public.log_audit_event(
    v_uid, p_actor_source, 'DEBT_WRITEOFF_POSTED', 'FRIEND', p_friend_id,
    'Wrote off ₹' || p_amount::TEXT || ' for ' || v_friend_name,
    jsonb_build_object('transaction_id', v_txn_id, 'amount', p_amount)
  );

  RETURN jsonb_build_object('ok', TRUE, 'transaction_id', v_txn_id, 'idempotent_hit', FALSE);
END;
$$;

-- 7. Immutable correction via REVERSAL transaction
CREATE OR REPLACE FUNCTION public.rpc_reverse_transaction(
  p_transaction_id UUID,
  p_reason TEXT DEFAULT 'Correction / reversal',
  p_idempotency_key TEXT DEFAULT NULL,
  p_actor_source TEXT DEFAULT 'WEB'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_orig RECORD;
  v_rev_txn_id UUID;
  v_entry RECORD;
  v_alloc RECORD;
  v_repayment_id UUID;
  v_shared_id UUID;
  v_existing_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  PERFORM public.assert_write_allowed();
  PERFORM set_config('app.ledger_rpc', '1', true);

  IF p_idempotency_key IS NOT NULL AND TRIM(p_idempotency_key) <> '' THEN
    SELECT id INTO v_existing_id FROM public.transactions WHERE user_id = v_uid AND idempotency_key = p_idempotency_key;
    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', TRUE, 'reversal_transaction_id', v_existing_id, 'reversed_transaction_id', p_transaction_id, 'idempotent_hit', TRUE);
    END IF;
  END IF;

  SELECT * INTO v_orig
  FROM public.transactions
  WHERE id = p_transaction_id AND user_id = v_uid
  FOR UPDATE;

  IF v_orig.id IS NULL THEN
    RAISE EXCEPTION 'Transaction not found' USING ERRCODE = '42501';
  END IF;

  IF v_orig.status <> 'POSTED' THEN
    RAISE EXCEPTION 'Transaction % is already %', p_transaction_id, v_orig.status USING ERRCODE = '22023';
  END IF;

  IF v_orig.txn_type IN ('REVERSAL', 'OPENING_BALANCE') THEN
    RAISE EXCEPTION 'Cannot reverse transaction of type %', v_orig.txn_type USING ERRCODE = '22023';
  END IF;

  -- Check shared expense / repayment integrity before reversing
  IF v_orig.txn_type = 'SHARED_EXPENSE' THEN
    SELECT id INTO v_shared_id FROM public.shared_expenses WHERE transaction_id = v_orig.id;
    IF EXISTS (SELECT 1 FROM public.expense_splits WHERE shared_expense_id = v_shared_id AND (paid_amount > 0 OR written_off_amount > 0)) THEN
      RAISE EXCEPTION 'Cannot reverse shared expense with existing repayments or write-offs; reverse repayments first' USING ERRCODE = '22023';
    END IF;
    UPDATE public.expense_splits SET status = 'REVERSED' WHERE shared_expense_id = v_shared_id;
  ELSIF v_orig.txn_type = 'FRIEND_REPAYMENT' THEN
    SELECT id INTO v_repayment_id FROM public.friend_repayments WHERE transaction_id = v_orig.id;
    FOR v_alloc IN SELECT * FROM public.repayment_allocations WHERE repayment_id = v_repayment_id
    LOOP
      UPDATE public.expense_splits
      SET
        paid_amount = paid_amount - v_alloc.amount,
        status = CASE
          WHEN (paid_amount - v_alloc.amount + written_off_amount) <= 0 THEN 'UNPAID'
          ELSE 'PARTIAL'
        END
      WHERE id = v_alloc.expense_split_id;
    END LOOP;
  END IF;

  INSERT INTO public.transactions (
    user_id, txn_type, status, occurred_at, effective_date, amount,
    description, account_id, counterparty_account_id, reversed_transaction_id,
    source_type, idempotency_key, notes
  ) VALUES (
    v_uid, 'REVERSAL', 'POSTED', NOW(), (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE, v_orig.amount,
    'Reversal of: ' || v_orig.description || ' (' || COALESCE(p_reason, 'Correction') || ')',
    v_orig.account_id, v_orig.counterparty_account_id, v_orig.id,
    'MANUAL', NULLIF(TRIM(p_idempotency_key), ''), p_reason
  ) RETURNING id INTO v_rev_txn_id;

  FOR v_entry IN SELECT * FROM public.ledger_entries WHERE transaction_id = v_orig.id
  LOOP
    INSERT INTO public.ledger_entries (
      user_id, transaction_id, account_id, entry_scope, direction, delta_amount, person_id, friend_id, occurred_at
    ) VALUES (
      v_uid, v_rev_txn_id, v_entry.account_id, v_entry.entry_scope,
      CASE WHEN v_entry.direction = 'DEBIT' THEN 'CREDIT' ELSE 'DEBIT' END,
      -v_entry.delta_amount, v_entry.person_id, v_entry.friend_id, NOW()
    );

    IF v_entry.entry_scope = 'ACCOUNT' AND v_entry.account_id IS NOT NULL THEN
      UPDATE public.accounts
      SET current_balance = current_balance - v_entry.delta_amount
      WHERE id = v_entry.account_id;
    END IF;
  END LOOP;

  UPDATE public.transactions SET status = 'REVERSED' WHERE id = v_orig.id;

  PERFORM public.assert_transaction_balanced(v_rev_txn_id);

  PERFORM public.log_audit_event(
    v_uid, p_actor_source, 'TRANSACTION_REVERSED', 'TRANSACTION', v_orig.id,
    'Reversed transaction ' || v_orig.id::TEXT || ' with ' || v_rev_txn_id::TEXT,
    jsonb_build_object('original_id', v_orig.id, 'reversal_id', v_rev_txn_id, 'reason', p_reason)
  );

  RETURN jsonb_build_object('ok', TRUE, 'reversal_transaction_id', v_rev_txn_id, 'reversed_transaction_id', v_orig.id);
END;
$$;

-- 8. Complete reconciliation session with documented BALANCE_ADJUSTMENT if variance exists
CREATE OR REPLACE FUNCTION public.rpc_complete_reconciliation(
  p_reconcile_date DATE,
  p_made_other_payments TEXT,
  p_cash_repayment_received BOOLEAN,
  p_family_transfer_occurred BOOLEAN,
  p_items JSONB, -- [{"account_id":"...","actual_balance":281.00,"notes":"..."}]
  p_notes TEXT DEFAULT NULL,
  p_source_type TEXT DEFAULT 'MANUAL',
  p_actor_source TEXT DEFAULT 'WEB'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_session_id UUID;
  v_item JSONB;
  v_acct RECORD;
  v_actual NUMERIC(14,2);
  v_variance NUMERIC(14,2);
  v_adj_txn_id UUID;
  v_adj_count INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  PERFORM public.assert_write_allowed();
  PERFORM set_config('app.ledger_rpc', '1', true);

  INSERT INTO public.reconciliation_sessions (
    user_id, reconcile_date, status, made_other_payments,
    cash_repayment_received, family_transfer_occurred, notes, completed_at
  ) VALUES (
    v_uid, p_reconcile_date, 'COMPLETED', p_made_other_payments,
    p_cash_repayment_received, p_family_transfer_occurred, p_notes, NOW()
  )
  ON CONFLICT (user_id, reconcile_date) DO UPDATE SET
    status = 'COMPLETED',
    made_other_payments = EXCLUDED.made_other_payments,
    cash_repayment_received = EXCLUDED.cash_repayment_received,
    family_transfer_occurred = EXCLUDED.family_transfer_occurred,
    notes = EXCLUDED.notes,
    completed_at = NOW()
  RETURNING id INTO v_session_id;

  DELETE FROM public.reconciliation_items WHERE session_id = v_session_id AND user_id = v_uid;

  IF p_items IS NOT NULL AND jsonb_typeof(p_items) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
      SELECT * INTO v_acct
      FROM public.accounts
      WHERE id = (v_item->>'account_id')::UUID AND user_id = v_uid
      FOR UPDATE;

      IF v_acct.id IS NULL THEN
        RAISE EXCEPTION 'Account not found in reconciliation item' USING ERRCODE = '42501';
      END IF;

      v_actual := (v_item->>'actual_balance')::NUMERIC(14,2);
      v_variance := v_actual - v_acct.current_balance;
      v_adj_txn_id := NULL;

      IF v_variance <> 0.00 THEN
        INSERT INTO public.transactions (
          user_id, txn_type, status, occurred_at, effective_date, amount,
          description, account_id, source_type, notes, metadata
        ) VALUES (
          v_uid, 'BALANCE_ADJUSTMENT', 'POSTED', NOW(), p_reconcile_date, ABS(v_variance),
          'Reconciliation adjustment for ' || v_acct.name || ' (' || p_reconcile_date::TEXT || ')',
          v_acct.id, p_source_type, v_item->>'notes',
          jsonb_build_object(
            'expected_balance', v_acct.current_balance,
            'actual_balance', v_actual,
            'signed_variance', v_variance,
            'reconciliation_session_id', v_session_id
          )
        ) RETURNING id INTO v_adj_txn_id;

        INSERT INTO public.ledger_entries (user_id, transaction_id, account_id, entry_scope, direction, delta_amount, occurred_at)
        VALUES
          (v_uid, v_adj_txn_id, v_acct.id, 'ACCOUNT', CASE WHEN v_variance > 0 THEN 'DEBIT' ELSE 'CREDIT' END, v_variance, NOW()),
          (v_uid, v_adj_txn_id, NULL, 'BALANCE_ADJUSTMENT', CASE WHEN v_variance > 0 THEN 'CREDIT' ELSE 'DEBIT' END, -v_variance, NOW());

        UPDATE public.accounts SET current_balance = v_actual WHERE id = v_acct.id;
        PERFORM public.assert_transaction_balanced(v_adj_txn_id);
        v_adj_count := v_adj_count + 1;
      END IF;

      INSERT INTO public.reconciliation_items (
        user_id, session_id, account_id, expected_balance, actual_balance, variance_amount, adjustment_transaction_id, notes
      ) VALUES (
        v_uid, v_session_id, v_acct.id, v_acct.current_balance, v_actual, v_variance, v_adj_txn_id, v_item->>'notes'
      );
    END LOOP;
  END IF;

  PERFORM public.log_audit_event(
    v_uid, p_actor_source, 'RECONCILIATION_COMPLETED', 'RECONCILIATION_SESSION', v_session_id,
    'Completed reconciliation for ' || p_reconcile_date::TEXT || ' (' || v_adj_count::TEXT || ' adjustments)',
    jsonb_build_object('reconcile_date', p_reconcile_date, 'adjustments', v_adj_count)
  );

  RETURN jsonb_build_object('ok', TRUE, 'session_id', v_session_id, 'adjustments_created', v_adj_count);
END;
$$;

-- 9. Read-only ledger integrity verification
CREATE OR REPLACE FUNCTION public.rpc_verify_ledger_integrity()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_unbalanced JSONB;
  v_mismatches JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('transaction_id', transaction_id, 'sum', s)), '[]'::JSONB)
  INTO v_unbalanced
  FROM (
    SELECT transaction_id, SUM(delta_amount) AS s
    FROM public.ledger_entries
    WHERE user_id = v_uid
    GROUP BY transaction_id
    HAVING SUM(delta_amount) <> 0.00
  ) t;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'account_id', a.id,
    'name', a.name,
    'current_balance', a.current_balance,
    'ledger_sum', COALESCE(l.ledger_sum, 0.00)
  )), '[]'::JSONB)
  INTO v_mismatches
  FROM public.accounts a
  LEFT JOIN (
    SELECT account_id, SUM(delta_amount) AS ledger_sum
    FROM public.ledger_entries
    WHERE user_id = v_uid AND entry_scope = 'ACCOUNT'
    GROUP BY account_id
  ) l ON l.account_id = a.id
  WHERE a.user_id = v_uid
    AND a.current_balance <> COALESCE(l.ledger_sum, 0.00);

  RETURN jsonb_build_object(
    'is_balanced', (jsonb_array_length(v_unbalanced) = 0 AND jsonb_array_length(v_mismatches) = 0),
    'unbalanced_transactions', v_unbalanced,
    'account_mismatches', v_mismatches
  );
END;
$$;
