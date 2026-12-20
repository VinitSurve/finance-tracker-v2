package com.vinit.financetracker.receivers

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import com.vinit.financetracker.data.SqlitePendingStore
import com.vinit.financetracker.notifications.NotificationHelper
import com.vinit.financetracker.parser.BankSmsParser

class BankSmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
        if (messages.isEmpty()) return

        // Reconstruct multipart SMS per sender
        val grouped = linkedMapOf<String, StringBuilder>()
        for (msg in messages) {
            val sender = msg.displayOriginatingAddress ?: "UNKNOWN"
            val body = msg.messageBody ?: ""
            grouped.getOrPut(sender) { StringBuilder() }.append(body)
        }

        val store = SqlitePendingStore(context)
        for ((sender, bodyBuilder) in grouped) {
            val parsed = BankSmsParser.parse(bodyBuilder.toString(), sender)
            if (parsed.isEligible) {
                val inserted = store.insertSmsIfUnique(parsed)
                if (inserted != null) {
                    NotificationHelper.showSmsConfirmationNotification(context, inserted)
                }
            }
        }
    }
}
