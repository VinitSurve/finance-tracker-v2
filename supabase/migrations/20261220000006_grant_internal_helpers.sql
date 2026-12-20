-- Grant execute on SECURITY INVOKER helper functions to authenticated (revoked from PUBLIC/anon)
GRANT EXECUTE ON FUNCTION public.assert_transaction_balanced(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.log_audit_event(UUID, TEXT, TEXT, TEXT, UUID, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_write_allowed_channel() TO authenticated;
GRANT EXECUTE ON FUNCTION public.assert_write_allowed() TO authenticated;
