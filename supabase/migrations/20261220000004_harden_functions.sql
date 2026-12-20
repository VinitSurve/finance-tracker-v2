-- Finance Tracker 2.0 — Function Search Path & Execute Privilege Hardening

ALTER FUNCTION public.set_updated_at() SET search_path = public;
ALTER FUNCTION public.prevent_mutation_on_append_only() SET search_path = public;
ALTER FUNCTION public.guard_account_balance_update() SET search_path = public;
ALTER FUNCTION public.is_write_allowed_channel() SET search_path = public;
ALTER FUNCTION public.assert_write_allowed() SET search_path = public;
ALTER FUNCTION public.assert_transaction_balanced(UUID) SET search_path = public;
ALTER FUNCTION public.log_audit_event(UUID, TEXT, TEXT, TEXT, UUID, TEXT, JSONB) SET search_path = public;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assert_transaction_balanced(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.log_audit_event(UUID, TEXT, TEXT, TEXT, UUID, TEXT, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prevent_mutation_on_append_only() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_account_balance_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;

-- Re-grant RPC execute only to authenticated users for business RPCs
REVOKE ALL ON FUNCTION public.rpc_initialize_onboarding(DATE, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_initialize_onboarding(DATE, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_post_transaction(TEXT, NUMERIC, UUID, TEXT, TIMESTAMPTZ, UUID, UUID, UUID, TEXT, UUID, TEXT, UUID, TEXT, UUID, TEXT, TEXT, TEXT, JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_post_transaction(TEXT, NUMERIC, UUID, TEXT, TIMESTAMPTZ, UUID, UUID, UUID, TEXT, UUID, TEXT, UUID, TEXT, UUID, TEXT, TEXT, TEXT, JSONB, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_link_family_funding(UUID, UUID, UUID, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_link_family_funding(UUID, UUID, UUID, NUMERIC, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_post_shared_expense(UUID, NUMERIC, NUMERIC, TEXT, TEXT, JSONB, TIMESTAMPTZ, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_post_shared_expense(UUID, NUMERIC, NUMERIC, TEXT, TEXT, JSONB, TIMESTAMPTZ, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_record_friend_repayment(UUID, UUID, NUMERIC, TIMESTAMPTZ, UUID, JSONB, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_record_friend_repayment(UUID, UUID, NUMERIC, TIMESTAMPTZ, UUID, JSONB, TEXT, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_writeoff_friend_debt(UUID, NUMERIC, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_writeoff_friend_debt(UUID, NUMERIC, UUID, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_reverse_transaction(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_reverse_transaction(UUID, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_complete_reconciliation(DATE, TEXT, BOOLEAN, BOOLEAN, JSONB, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_complete_reconciliation(DATE, TEXT, BOOLEAN, BOOLEAN, JSONB, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_verify_ledger_integrity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_verify_ledger_integrity() TO authenticated;
