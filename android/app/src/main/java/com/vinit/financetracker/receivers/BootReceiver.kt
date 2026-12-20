package com.vinit.financetracker.receivers

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.vinit.financetracker.work.ReconciliationScheduler

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            ReconciliationScheduler.scheduleNext815PmIst(context)
        }
    }
}
