package com.vinit.financetracker.notifications

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.vinit.financetracker.MainActivity
import com.vinit.financetracker.data.PendingSmsItem

object NotificationHelper {
    const val CHANNEL_SMS = "bank_sms_confirmations"
    const val CHANNEL_RECONCILIATION = "daily_reconciliation"
    const val EXTRA_NAV_TARGET = "nav_target"
    const val EXTRA_SMS_ID = "sms_id"

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val smsChannel = NotificationChannel(
                CHANNEL_SMS,
                "Bank SMS Transaction Prompts",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Prompts you to classify detected bank debits and credits before posting"
            }
            val reconChannel = NotificationChannel(
                CHANNEL_RECONCILIATION,
                "Daily 8:15 PM Reconciliation",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Daily Asia/Kolkata reconciliation check-in"
            }
            nm.createNotificationChannel(smsChannel)
            nm.createNotificationChannel(reconChannel)
        }
    }

    fun showSmsConfirmationNotification(context: Context, item: PendingSmsItem) {
        if (!canPostNotifications(context)) return
        ensureChannels(context)

        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(EXTRA_NAV_TARGET, "confirm_sms")
            putExtra(EXTRA_SMS_ID, item.id)
        }
        val pi = PendingIntent.getActivity(
            context,
            item.id.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val counterparty = item.merchant ?: item.counterpartyVpa ?: (item.bankCode ?: "Bank")
        val refSuffix = item.upiRef?.takeLast(4)?.let { " · Ref ...$it" } ?: ""
        val dateText = item.dateStr ?: "Today"
        val dirLabel = if (item.direction.name == "CREDIT") "Credit" else "Debit"

        val notif = NotificationCompat.Builder(context, CHANNEL_SMS)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("$dirLabel ₹${item.amount} — Classify Transaction")
            .setContentText("$counterparty · $dateText$refSuffix")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()

        NotificationManagerCompat.from(context).notify(item.id.hashCode(), notif)
    }

    fun showDailyReconciliationNotification(context: Context, dateStr: String) {
        if (!canPostNotifications(context)) return
        ensureChannels(context)

        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(EXTRA_NAV_TARGET, "reconcile")
        }
        val pi = PendingIntent.getActivity(
            context,
            8150,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notif = NotificationCompat.Builder(context, CHANNEL_RECONCILIATION)
            .setSmallIcon(android.R.drawable.ic_menu_agenda)
            .setContentTitle("8:15 PM Reconciliation ($dateStr)")
            .setContentText("Did you make any other payments today? Tap to review & reconcile.")
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()

        NotificationManagerCompat.from(context).notify(8150, notif)
    }

    private fun canPostNotifications(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        }
        return true
    }
}
