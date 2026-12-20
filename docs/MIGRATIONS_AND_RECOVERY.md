# Migrations, Rollback & Recovery Procedures

## Applied Migrations (`supabase/migrations/`)
1. `20261220000001_initial_schema.sql` — All 22 tables, UUID primary keys, `NUMERIC(14,2)` monetary columns, foreign keys, deduplication unique constraints, and performance indexes.
2. `20261220000002_rls_and_security.sql` — Ledger & audit immutability triggers, `accounts.current_balance` mutation guard, `is_write_allowed_channel()` mobile-PWA read-only enforcement, `handle_new_user()` profile trigger, and owner-scoped RLS policies.
3. `20261220000003_accounting_rpcs.sql` — Atomic `SECURITY INVOKER` ledger RPCs (`rpc_initialize_onboarding`, `rpc_post_transaction`, `rpc_link_family_funding`, `rpc_post_shared_expense`, `rpc_record_friend_repayment`, `rpc_writeoff_friend_debt`, `rpc_reverse_transaction`, `rpc_complete_reconciliation`, `rpc_verify_ledger_integrity`).
4. `20261220000004_harden_functions.sql` — Pins `search_path = public` on all helper functions and revokes `PUBLIC`/`anon` execute privileges.
5. `20261220000005_table_grants.sql` — Explicit table grants for `authenticated`, zero table grants for `anon`.
6. `20261220000006_grant_internal_helpers.sql` — Grants `EXECUTE` on internal `SECURITY INVOKER` helpers solely to `authenticated`.

## Running Migrations on a Clean Database
```bash
supabase link --project-ref <your-project-ref>
supabase db push --remote
```

## Rollback & Recovery
- **Transaction corrections**: Never `DELETE` or `UPDATE` rows in `ledger_entries`. Use `rpc_reverse_transaction(transaction_id, reason)` from the Transactions UI (`/transactions`) or SQL.
- **Ledger verification**: Call `SELECT public.rpc_verify_ledger_integrity();` (or check Settings in the web app) to confirm every transaction sums to `0.00` and every account `current_balance` matches `SUM(ledger_entries.delta_amount)`.
- **Schema rollback**: Forward-fix migrations are preferred in production. If rolling back on a staging database prior to data entry, drop tables in reverse dependency order or restore from a Supabase Point-in-Time / `pg_dump` snapshot:
```bash
supabase db dump --remote -f backup_schema.sql
supabase db dump --remote --data-only -f backup_data.sql
```
