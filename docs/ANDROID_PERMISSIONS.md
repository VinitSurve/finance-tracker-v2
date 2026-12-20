# Android Companion Permissions, SMS Capture & Scheduling

## Permissions Used
- `android.permission.RECEIVE_SMS` & `android.permission.READ_SMS`:
  - Used **only** by `BankSmsReceiver` to inspect incoming bank transaction SMS locally on-device.
  - The app **never** requests to become the default SMS application (`ROLE_SMS` is not declared).
  - **Play Store note**: On personal private sideloaded/ADB builds, `RECEIVE_SMS` works directly once granted by the user in Settings/runtime prompt. Play Store distribution requires Google Play SMS/Call Log declaration approval; therefore, the app includes an explicit **Share / Paste SMS Import fallback** (`ACTION_SEND` `text/plain` + in-app paste box) that works with zero SMS permissions.
- `android.permission.POST_NOTIFICATIONS` (Android 13+ / API 33+):
  - Displays local transaction classification prompts and the 8:15 PM IST daily reconciliation check-in.
  - If denied, pending items remain visible inside the app's **SMS** and **Reconcile** tabs.
- `android.permission.RECEIVE_BOOT_COMPLETED`:
  - Re-registers the daily 8:15 PM `Asia/Kolkata` `WorkManager` check after device reboot.

## Daily 8:15 PM Asia/Kolkata Reconciliation Scheduling
- Implemented with `WorkManager` (`OneTimeWorkRequest` targeting `20:15` in `ZoneId.of("Asia/Kolkata")`, automatically rescheduling for the next day upon execution).
- **Exact-alarm limitations**: Android 12–14+ restricts `SCHEDULE_EXACT_ALARM` unless granted special app access. By using inexact `WorkManager` scheduling by default, the app avoids restricted exact-alarm permissions while delivering reminders around 8:15 PM IST even when the Next.js PWA is closed.
- If the device is powered off or Doze delays the reminder past 8:15 PM, the app detects `last_reconciled_date != todayIST` on next launch and displays a **Pending Daily Reconciliation** banner on Overview.

## Privacy & Redaction
- `BankSmsParser` extracts minimal normalized metadata (`direction`, `amount`, `accountSuffix`, `upiRef`, `counterpartyVpa`, `merchant`, `balanceAfter`, `occurredAtIso`) and masks long account/reference numbers (`XXXX0139`, `****3881`).
- Unconfirmed SMS never modify account balances or ledger entries until explicitly confirmed by the user.
- Offline confirmations are stored in local SQLite (`sync_outbox`) with deterministic `idempotency_key`s and synced via `SyncWorker` when connectivity returns.
