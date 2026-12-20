package com.vinit.financetracker.work

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import java.time.Duration
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.concurrent.TimeUnit

object ReconciliationScheduler {
    private const val WORK_RECON = "daily_815pm_ist_reconciliation"
    private const val WORK_SYNC = "offline_outbox_sync"

    val IST_ZONE: ZoneId = ZoneId.of("Asia/Kolkata")

    fun computeDelayMinutesToNext815Pm(now: ZonedDateTime = ZonedDateTime.now(IST_ZONE)): Long {
        var target = now.withHour(20).withMinute(15).withSecond(0).withNano(0)
        if (!target.isAfter(now)) {
            target = target.plusDays(1)
        }
        return Duration.between(now, target).toMinutes().coerceAtLeast(1)
    }

    fun todayIstDate(now: ZonedDateTime = ZonedDateTime.now(IST_ZONE)): String =
        now.toLocalDate().toString()

    /**
     * Uses WorkManager inexact scheduling (no SCHEDULE_EXACT_ALARM requirement)
     * so the daily 8:15 PM Asia/Kolkata reminder works reliably even when PWA is closed.
     */
    fun scheduleNext815PmIst(context: Context) {
        val delayMinutes = computeDelayMinutesToNext815Pm()
        val req = OneTimeWorkRequestBuilder<ReconciliationWorker>()
            .setInitialDelay(delayMinutes, TimeUnit.MINUTES)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(
            WORK_RECON,
            ExistingWorkPolicy.REPLACE,
            req
        )
    }

    fun enqueueSyncWhenConnected(context: Context) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val req = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(constraints)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(
            WORK_SYNC,
            ExistingWorkPolicy.REPLACE,
            req
        )
    }
}
