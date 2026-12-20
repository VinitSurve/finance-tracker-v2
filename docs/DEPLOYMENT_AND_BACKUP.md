# Deployment, Environment & Backup Guide

## 1. Repository Privacy
- Ensure `https://github.com/VinitSurve/finance-tracker-v2` is set to **Private** in GitHub Repository Settings.
- Never commit `.env`, `web/.env.local`, `android/local.properties`, or keystores.

## 2. Web Application (`web/`)
Required environment variables in `web/.env.local` (or hosting provider such as Vercel):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY` (server-side only, used for tests/admin; never `NEXT_PUBLIC_`)
- `GROQ_API_KEY` (optional, server-side only)
- `GROQ_MODEL` (optional, e.g. `qwen/qwen3.8-27b`)

Build and run:
```bash
cd web
pnpm install
pnpm typecheck
pnpm build
pnpm start
```

## 3. Android Companion (`android/`)
Add to `android/local.properties` (git-ignored):
```properties
sdk.dir=/Users/vinit/Library/Android/sdk
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<sb_publishable_...>
```
Build debug APK & run unit tests:
```bash
cd android
./gradlew testDebugUnitTest assembleDebug
# APK output: android/app/build/outputs/apk/debug/app-debug.apk
```
Install on connected ADB device:
```bash
adb devices
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

## 4. Backup & Recovery
- Enable Supabase automated daily backups in the Supabase Dashboard.
- Export periodic ledger CSV and PDF reports from `/transactions` and `/analytics`.
- Run `rpc_verify_ledger_integrity()` periodically to confirm zero drift.

## 5. Known Limitations
- **Physical device ADB availability**: Wireless debugging ADB must be paired/connected (`adb connect <ip>:<port>`) on the local network before `adb install` and on-device testing can execute.
- **Play Store SMS Policy**: Direct `RECEIVE_SMS` capture is intended for personal private installation; Play Store distribution requires Google Play permissions review or using the built-in Share/Import SMS fallback.
- **WorkManager 8:15 PM window**: Uses battery-friendly inexact scheduling (`±15 min` under OS Doze) rather than restricted exact-alarm permissions; missed days trigger an in-app pending reconciliation banner.
