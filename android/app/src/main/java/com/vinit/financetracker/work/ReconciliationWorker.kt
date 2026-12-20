package com.vinit.financetracker.work

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.vinit.financetracker.data.SqlitePendingStore
import com.vinit.financetracker.notifications.NotificationHelper

class ReconciliationWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val store = SqlitePendingStore(applicationContext)
        val today = ReconciliationScheduler.todayIstDate()
        val lastDone = store.getLastReconciledDate()

        if (lastDone != today) {
            NotificationHelper.showDailyReconciliationNotification(applicationContext, today)
        }

        // Schedule tomorrow's 8:15 PM IST check-in
        ReconciliationScheduler.scheduleNext815PmIst(applicationContext)
        return Result.success()
    }
}
