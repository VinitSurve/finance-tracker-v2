package com.vinit.financetracker.work

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.vinit.financetracker.data.SqlitePendingStore
import com.vinit.financetracker.network.SupabaseCompanionClient

class SyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val client = SupabaseCompanionClient(applicationContext)
        if (!client.isSignedIn()) return Result.success()

        val store = SqlitePendingStore(applicationContext)
        val pending = store.getPendingOutbox()
        if (pending.isEmpty()) return Result.success()

        var anyTransientFailure = false
        for (op in pending) {
            val res = client.executeOutboxOperation(op)
            if (res.isSuccess) {
                store.markOutboxSynced(op.id)
            } else {
                val msg = res.exceptionOrNull()?.message ?: "Sync failed"
                store.markOutboxAttemptFailed(op.id, msg)
                anyTransientFailure = true
            }
        }
        return if (anyTransientFailure) Result.retry() else Result.success()
    }
}
