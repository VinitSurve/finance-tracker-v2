-- Finance Tracker 2.0 — Explicit Table & Schema Privileges for authenticated role
-- anon receives zero table access on private financial data.

GRANT USAGE ON SCHEMA public TO authenticated;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_methods TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.people TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.friends TO authenticated;
GRANT SELECT, INSERT ON public.transaction_groups TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.transactions TO authenticated;
GRANT SELECT, INSERT ON public.ledger_entries TO authenticated;
GRANT SELECT, INSERT ON public.funding_allocations TO authenticated;
GRANT SELECT, INSERT ON public.shared_expenses TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.expense_splits TO authenticated;
GRANT SELECT, INSERT ON public.friend_repayments TO authenticated;
GRANT SELECT, INSERT ON public.repayment_allocations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.bank_sms_events TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.reconciliation_sessions TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.reconciliation_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.budgets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recurring_payments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.financial_goals TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.notification_preferences TO authenticated;
GRANT SELECT, INSERT ON public.audit_events TO authenticated;
