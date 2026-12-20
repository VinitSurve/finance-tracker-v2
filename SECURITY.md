# Security Policy

## Supported Versions

| Component | Version | Supported |
| --- | --- | --- |
| Next.js Web & API (`web/`) | 2.0.x | Yes |
| Android Companion (`android/`) | 2.0.x | Yes |
| Supabase Migrations (`supabase/`) | Latest `main` | Yes |

## Reporting a Vulnerability

**Please do NOT report security vulnerabilities in public GitHub issues, pull requests, or discussions.**

If you discover a vulnerability in Finance Tracker 2.0 (including authentication, Supabase RLS, accounting invariants, API validation, or Android SMS/storage handling):

1. Open a **Private Vulnerability Report** via GitHub Security Advisories (`Security -> Advisories -> Report a vulnerability`) on `https://github.com/VinitSurve/finance-tracker-v2`.
2. Include steps to reproduce, affected files/endpoints, and potential impact. Do not include real personal financial data, bank SMS messages, or live credentials.

We will acknowledge reports within **72 hours**, investigate, and publish a fix before any public disclosure.

## Security Architecture Highlights
- Supabase Row-Level Security (RLS) is enabled across all 22 tables (`user_id = auth.uid()`).
- `ledger_entries` and `audit_events` are append-only at the PostgreSQL trigger level; corrections require `REVERSAL` transactions.
- `SUPABASE_SECRET_KEY` and `GROQ_API_KEY` are strictly server-side and never included in browser bundles or Android builds.
- Mobile browser/PWA sessions are enforced as read-only at both the Next.js API layer and PostgreSQL RLS/RPC layer.
