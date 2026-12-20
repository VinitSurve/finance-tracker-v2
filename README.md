# Finance Tracker 2.0

Personal double-entry financial management system tracking **Bank Account (via Google Pay / UPI)**, **Physical Wallet**, and **Piggy Bank** in **INR (₹)** (`Asia/Kolkata`).

## Structure
- `supabase/migrations/` — PostgreSQL schema, RLS, immutability triggers, and atomic double-entry ledger RPCs
- `web/` — Next.js App Router + TypeScript + Tailwind CSS + PWA + Groq optional insights + CSV/PDF export
- `android/` — Native Kotlin Jetpack Compose Android companion with SMS broadcast capture, configurable parser, offline SQLite outbox sync, and daily 8:15 PM IST reconciliation
- `docs/` — Architecture, migrations & recovery, Android permissions, and deployment guides

## Quick Verification
```bash
# Web unit + live Supabase integration tests + build
cd web && pnpm test && pnpm typecheck && pnpm build

# Android unit tests + debug APK
cd android && ./gradlew testDebugUnitTest assembleDebug
```
