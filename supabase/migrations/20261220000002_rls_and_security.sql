-- Finance Tracker 2.0 — Row Level Security, Ledger Immutability & Mobile Read-Only Enforcement

-- 1. Immutability guards for ledger_entries & audit_events
CREATE OR REPLACE FUNCTION public.prevent_mutation_on_append_only()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only and immutable; use a REVERSAL transaction instead of %', TG_TABLE_NAME, TG_OP
    USING ERRCODE = '42501';
END;
$$;

CREATE TRIGGER trg_ledger_entries_immutable
  BEFORE UPDATE OR DELETE ON public.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION public.prevent_mutation_on_append_only();

CREATE TRIGGER trg_audit_events_immutable
  BEFORE UPDATE OR DELETE ON public.audit_events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_mutation_on_append_only();

-- 2. Guard accounts.current_balance so it can ONLY change inside atomic ledger RPCs
CREATE OR REPLACE FUNCTION public.guard_account_balance_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.current_balance IS DISTINCT FROM OLD.current_balance OR NEW.opening_balance IS DISTINCT FROM OLD.opening_balance)
     AND COALESCE(current_setting('app.ledger_rpc', true), '') <> '1' THEN
    RAISE EXCEPTION 'Direct balance modification is forbidden. Use atomic ledger RPC functions.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_accounts_guard_balance
  BEFORE UPDATE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.guard_account_balance_update();

-- 3. Mobile browser / PWA read-only enforcement at the database level
CREATE OR REPLACE FUNCTION public.is_write_allowed_channel()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_headers_raw TEXT;
  v_headers JSONB;
  v_channel TEXT;
  v_ua TEXT;
  v_ch_mobile TEXT;
BEGIN
  v_headers_raw := current_setting('request.headers', true);
  IF v_headers_raw IS NULL OR v_headers_raw = '' THEN
    RETURN TRUE;
  END IF;

  BEGIN
    v_headers := v_headers_raw::JSONB;
  EXCEPTION WHEN OTHERS THEN
    RETURN TRUE;
  END;

  v_channel := LOWER(COALESCE(v_headers->>'x-ft-client-channel', ''));
  v_ua := LOWER(COALESCE(v_headers->>'user-agent', ''));
  v_ch_mobile := LOWER(COALESCE(v_headers->>'sec-ch-ua-mobile', ''));

  IF v_channel = 'mobile-pwa' THEN
    RETURN FALSE;
  END IF;

  IF v_channel = 'android-companion' AND v_ua LIKE 'financetrackerandroid/%' THEN
    RETURN TRUE;
  END IF;

  IF v_ch_mobile = '?1' THEN
    RETURN FALSE;
  END IF;

  IF v_ua ~ '(iphone|ipad|ipod|blackberry|opera mini|iemobile|windows phone|android.*mobile|mobile.*safari)'
     AND v_ua NOT LIKE 'financetrackerandroid/%' THEN
    RETURN FALSE;
  END IF;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_write_allowed()
RETURNS VOID
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  IF NOT public.is_write_allowed_channel() THEN
    RAISE EXCEPTION 'Mobile browser/PWA sessions are strictly read-only. Use desktop web or the native Android companion.'
      USING ERRCODE = '42501';
  END IF;
END;
$$;

-- 4. Auto-create profile row on user signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'display_name', SPLIT_PART(COALESCE(NEW.email, 'Owner'), '@', 1)))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.notification_preferences (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 5. Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funding_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friend_repayments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repayment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_sms_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reconciliation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reconciliation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT USING (id = auth.uid());
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT WITH CHECK (id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid() AND public.is_write_allowed_channel());

-- Helper macro pattern for standard user-owned tables:
-- SELECT: user_id = auth.uid()
-- INSERT/UPDATE/DELETE: user_id = auth.uid() AND public.is_write_allowed_channel()

CREATE POLICY accounts_select_own ON public.accounts FOR SELECT USING (user_id = auth.uid());
CREATE POLICY accounts_insert_own ON public.accounts FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY accounts_update_own ON public.accounts FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY payment_methods_select_own ON public.payment_methods FOR SELECT USING (user_id = auth.uid());
CREATE POLICY payment_methods_insert_own ON public.payment_methods FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY payment_methods_update_own ON public.payment_methods FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY payment_methods_delete_own ON public.payment_methods FOR DELETE USING (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY people_select_own ON public.people FOR SELECT USING (user_id = auth.uid());
CREATE POLICY people_insert_own ON public.people FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY people_update_own ON public.people FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY people_delete_own ON public.people FOR DELETE USING (user_id = auth.uid() AND public.is_write_allowed_channel() AND NOT is_system);

CREATE POLICY categories_select_own ON public.categories FOR SELECT USING (user_id = auth.uid());
CREATE POLICY categories_insert_own ON public.categories FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY categories_update_own ON public.categories FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY categories_delete_own ON public.categories FOR DELETE USING (user_id = auth.uid() AND public.is_write_allowed_channel() AND NOT is_system);

CREATE POLICY friends_select_own ON public.friends FOR SELECT USING (user_id = auth.uid());
CREATE POLICY friends_insert_own ON public.friends FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY friends_update_own ON public.friends FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY friends_delete_own ON public.friends FOR DELETE USING (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY transaction_groups_select_own ON public.transaction_groups FOR SELECT USING (user_id = auth.uid());
CREATE POLICY transaction_groups_insert_own ON public.transaction_groups FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY transactions_select_own ON public.transactions FOR SELECT USING (user_id = auth.uid());
CREATE POLICY transactions_insert_own ON public.transactions FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY transactions_update_own ON public.transactions FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY ledger_entries_select_own ON public.ledger_entries FOR SELECT USING (user_id = auth.uid());
CREATE POLICY ledger_entries_insert_own ON public.ledger_entries FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY funding_allocations_select_own ON public.funding_allocations FOR SELECT USING (user_id = auth.uid());
CREATE POLICY funding_allocations_insert_own ON public.funding_allocations FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY shared_expenses_select_own ON public.shared_expenses FOR SELECT USING (user_id = auth.uid());
CREATE POLICY shared_expenses_insert_own ON public.shared_expenses FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY expense_splits_select_own ON public.expense_splits FOR SELECT USING (user_id = auth.uid());
CREATE POLICY expense_splits_insert_own ON public.expense_splits FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY expense_splits_update_own ON public.expense_splits FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY friend_repayments_select_own ON public.friend_repayments FOR SELECT USING (user_id = auth.uid());
CREATE POLICY friend_repayments_insert_own ON public.friend_repayments FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY repayment_allocations_select_own ON public.repayment_allocations FOR SELECT USING (user_id = auth.uid());
CREATE POLICY repayment_allocations_insert_own ON public.repayment_allocations FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY bank_sms_events_select_own ON public.bank_sms_events FOR SELECT USING (user_id = auth.uid());
CREATE POLICY bank_sms_events_insert_own ON public.bank_sms_events FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY bank_sms_events_update_own ON public.bank_sms_events FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY reconciliation_sessions_select_own ON public.reconciliation_sessions FOR SELECT USING (user_id = auth.uid());
CREATE POLICY reconciliation_sessions_insert_own ON public.reconciliation_sessions FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY reconciliation_sessions_update_own ON public.reconciliation_sessions FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY reconciliation_items_select_own ON public.reconciliation_items FOR SELECT USING (user_id = auth.uid());
CREATE POLICY reconciliation_items_insert_own ON public.reconciliation_items FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY reconciliation_items_delete_own ON public.reconciliation_items FOR DELETE USING (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY budgets_select_own ON public.budgets FOR SELECT USING (user_id = auth.uid());
CREATE POLICY budgets_insert_own ON public.budgets FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY budgets_update_own ON public.budgets FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY budgets_delete_own ON public.budgets FOR DELETE USING (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY recurring_payments_select_own ON public.recurring_payments FOR SELECT USING (user_id = auth.uid());
CREATE POLICY recurring_payments_insert_own ON public.recurring_payments FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY recurring_payments_update_own ON public.recurring_payments FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY recurring_payments_delete_own ON public.recurring_payments FOR DELETE USING (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY financial_goals_select_own ON public.financial_goals FOR SELECT USING (user_id = auth.uid());
CREATE POLICY financial_goals_insert_own ON public.financial_goals FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY financial_goals_update_own ON public.financial_goals FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY financial_goals_delete_own ON public.financial_goals FOR DELETE USING (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY notification_preferences_select_own ON public.notification_preferences FOR SELECT USING (user_id = auth.uid());
CREATE POLICY notification_preferences_insert_own ON public.notification_preferences FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
CREATE POLICY notification_preferences_update_own ON public.notification_preferences FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());

CREATE POLICY audit_events_select_own ON public.audit_events FOR SELECT USING (user_id = auth.uid());
CREATE POLICY audit_events_insert_own ON public.audit_events FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_write_allowed_channel());
