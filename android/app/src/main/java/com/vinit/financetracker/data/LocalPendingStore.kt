package com.vinit.financetracker.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.vinit.financetracker.parser.ParsedBankSms
import com.vinit.financetracker.parser.SmsDirection
import java.util.UUID

enum class LocalSmsStatus {
    PENDING_CONFIRMATION,
    CONFIRMED_QUEUED,
    SYNCED,
    IGNORED
}

enum class OutboxStatus {
    PENDING,
    SYNCED,
    FAILED
}

data class PendingSmsItem(
    val id: String,
    val dedupeKey: String,
    val fallbackFingerprint: String,
    val direction: SmsDirection,
    val amount: String,
    val accountSuffix: String?,
    val bankCode: String?,
    val upiRef: String?,
    val counterpartyVpa: String?,
    val merchant: String?,
    val balanceAfter: String?,
    val txMode: String?,
    val dateStr: String?,
    val timeStr: String?,
    val occurredAtIso: String?,
    val isRefundOrReversal: Boolean,
    val redactedPreview: String,
    val status: LocalSmsStatus,
    val createdAtMs: Long
)

data class OutboxOperation(
    val id: String,
    val idempotencyKey: String,
    val operationType: String, // POST_TRANSACTION | FRIEND_REPAYMENT | SHARED_EXPENSE | RECONCILIATION | SMS_EVENT
    val payloadJson: String,
    val relatedSmsId: String?,
    val status: OutboxStatus,
    val attempts: Int,
    val lastError: String?,
    val createdAtMs: Long
)

interface PendingQueueStore {
    fun insertSmsIfUnique(parsed: ParsedBankSms, nowMs: Long = System.currentTimeMillis()): PendingSmsItem?
    fun getPendingSms(): List<PendingSmsItem>
    fun getSmsById(id: String): PendingSmsItem?
    fun markSmsStatus(id: String, status: LocalSmsStatus)
    fun enqueueOutbox(op: OutboxOperation): Boolean
    fun getPendingOutbox(): List<OutboxOperation>
    fun markOutboxSynced(id: String)
    fun markOutboxAttemptFailed(id: String, error: String)
    fun getLastReconciledDate(): String?
    fun setLastReconciledDate(dateStr: String)
}

class InMemoryPendingStore : PendingQueueStore {
    private val smsList = mutableListOf<PendingSmsItem>()
    private val outbox = mutableListOf<OutboxOperation>()
    private var lastReconciled: String? = null

    override fun insertSmsIfUnique(parsed: ParsedBankSms, nowMs: Long): PendingSmsItem? {
        if (!parsed.isEligible || parsed.amount == null) return null
        val dup = smsList.any {
            it.dedupeKey == parsed.dedupeKey || it.fallbackFingerprint == parsed.fallbackFingerprint
        }
        if (dup) return null
        val item = PendingSmsItem(
            id = UUID.randomUUID().toString(),
            dedupeKey = parsed.dedupeKey,
            fallbackFingerprint = parsed.fallbackFingerprint,
            direction = parsed.direction,
            amount = parsed.amount,
            accountSuffix = parsed.accountSuffix,
            bankCode = parsed.bankCode,
            upiRef = parsed.upiRef,
            counterpartyVpa = parsed.counterpartyVpa,
            merchant = parsed.merchant,
            balanceAfter = parsed.balanceAfter,
            txMode = parsed.txMode,
            dateStr = parsed.dateStr,
            timeStr = parsed.timeStr,
            occurredAtIso = parsed.occurredAtIso,
            isRefundOrReversal = parsed.isRefundOrReversal,
            redactedPreview = parsed.redactedPreview,
            status = LocalSmsStatus.PENDING_CONFIRMATION,
            createdAtMs = nowMs
        )
        smsList.add(0, item)
        return item
    }

    override fun getPendingSms(): List<PendingSmsItem> =
        smsList.filter { it.status == LocalSmsStatus.PENDING_CONFIRMATION }

    override fun getSmsById(id: String): PendingSmsItem? = smsList.find { it.id == id }

    override fun markSmsStatus(id: String, status: LocalSmsStatus) {
        val idx = smsList.indexOfFirst { it.id == id }
        if (idx >= 0) smsList[idx] = smsList[idx].copy(status = status)
    }

    override fun enqueueOutbox(op: OutboxOperation): Boolean {
        if (outbox.any { it.idempotencyKey == op.idempotencyKey }) return false
        outbox.add(op)
        return true
    }

    override fun getPendingOutbox(): List<OutboxOperation> =
        outbox.filter { it.status != OutboxStatus.SYNCED }

    override fun markOutboxSynced(id: String) {
        val idx = outbox.indexOfFirst { it.id == id }
        if (idx >= 0) {
            outbox[idx] = outbox[idx].copy(status = OutboxStatus.SYNCED)
            outbox[idx].relatedSmsId?.let { markSmsStatus(it, LocalSmsStatus.SYNCED) }
        }
    }

    override fun markOutboxAttemptFailed(id: String, error: String) {
        val idx = outbox.indexOfFirst { it.id == id }
        if (idx >= 0) {
            val cur = outbox[idx]
            outbox[idx] = cur.copy(status = OutboxStatus.FAILED, attempts = cur.attempts + 1, lastError = error)
        }
    }

    override fun getLastReconciledDate(): String? = lastReconciled
    override fun setLastReconciledDate(dateStr: String) {
        lastReconciled = dateStr
    }
}

class SqlitePendingStore(context: Context) :
    SQLiteOpenHelper(context.applicationContext, "finance_tracker_companion.db", null, 1),
    PendingQueueStore {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE pending_sms_events (
                id TEXT PRIMARY KEY,
                dedupe_key TEXT UNIQUE NOT NULL,
                fallback_fingerprint TEXT UNIQUE NOT NULL,
                direction TEXT NOT NULL,
                amount TEXT NOT NULL,
                account_suffix TEXT,
                bank_code TEXT,
                upi_ref TEXT,
                counterparty_vpa TEXT,
                merchant TEXT,
                balance_after TEXT,
                tx_mode TEXT,
                date_str TEXT,
                time_str TEXT,
                occurred_at_iso TEXT,
                is_refund INTEGER NOT NULL DEFAULT 0,
                redacted_preview TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at_ms INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE sync_outbox (
                id TEXT PRIMARY KEY,
                idempotency_key TEXT UNIQUE NOT NULL,
                operation_type TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                related_sms_id TEXT,
                status TEXT NOT NULL,
                attempts INTEGER NOT NULL DEFAULT 0,
                last_error TEXT,
                created_at_ms INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE kv_state (
                k TEXT PRIMARY KEY,
                v TEXT NOT NULL
            )
            """.trimIndent()
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    override fun insertSmsIfUnique(parsed: ParsedBankSms, nowMs: Long): PendingSmsItem? {
        if (!parsed.isEligible || parsed.amount == null) return null
        val id = UUID.randomUUID().toString()
        val values = ContentValues().apply {
            put("id", id)
            put("dedupe_key", parsed.dedupeKey)
            put("fallback_fingerprint", parsed.fallbackFingerprint)
            put("direction", parsed.direction.name)
            put("amount", parsed.amount)
            put("account_suffix", parsed.accountSuffix)
            put("bank_code", parsed.bankCode)
            put("upi_ref", parsed.upiRef)
            put("counterparty_vpa", parsed.counterpartyVpa)
            put("merchant", parsed.merchant)
            put("balance_after", parsed.balanceAfter)
            put("tx_mode", parsed.txMode)
            put("date_str", parsed.dateStr)
            put("time_str", parsed.timeStr)
            put("occurred_at_iso", parsed.occurredAtIso)
            put("is_refund", if (parsed.isRefundOrReversal) 1 else 0)
            put("redacted_preview", parsed.redactedPreview)
            put("status", LocalSmsStatus.PENDING_CONFIRMATION.name)
            put("created_at_ms", nowMs)
        }
        val rowId = writableDatabase.insertWithOnConflict(
            "pending_sms_events",
            null,
            values,
            SQLiteDatabase.CONFLICT_IGNORE
        )
        if (rowId == -1L) return null
        return getSmsById(id)
    }

    override fun getPendingSms(): List<PendingSmsItem> {
        val list = mutableListOf<PendingSmsItem>()
        readableDatabase.rawQuery(
            "SELECT * FROM pending_sms_events WHERE status = ? ORDER BY created_at_ms DESC",
            arrayOf(LocalSmsStatus.PENDING_CONFIRMATION.name)
        ).use { c ->
            while (c.moveToNext()) list.add(readSmsCursor(c))
        }
        return list
    }

    override fun getSmsById(id: String): PendingSmsItem? {
        readableDatabase.rawQuery(
            "SELECT * FROM pending_sms_events WHERE id = ? LIMIT 1",
            arrayOf(id)
        ).use { c ->
            return if (c.moveToFirst()) readSmsCursor(c) else null
        }
    }

    override fun markSmsStatus(id: String, status: LocalSmsStatus) {
        val cv = ContentValues().apply { put("status", status.name) }
        writableDatabase.update("pending_sms_events", cv, "id = ?", arrayOf(id))
    }

    override fun enqueueOutbox(op: OutboxOperation): Boolean {
        val cv = ContentValues().apply {
            put("id", op.id)
            put("idempotency_key", op.idempotencyKey)
            put("operation_type", op.operationType)
            put("payload_json", op.payloadJson)
            put("related_sms_id", op.relatedSmsId)
            put("status", op.status.name)
            put("attempts", op.attempts)
            put("last_error", op.lastError)
            put("created_at_ms", op.createdAtMs)
        }
        val rowId = writableDatabase.insertWithOnConflict(
            "sync_outbox",
            null,
            cv,
            SQLiteDatabase.CONFLICT_IGNORE
        )
        return rowId != -1L
    }

    override fun getPendingOutbox(): List<OutboxOperation> {
        val list = mutableListOf<OutboxOperation>()
        readableDatabase.rawQuery(
            "SELECT * FROM sync_outbox WHERE status <> ? ORDER BY created_at_ms ASC",
            arrayOf(OutboxStatus.SYNCED.name)
        ).use { c ->
            while (c.moveToNext()) {
                list.add(
                    OutboxOperation(
                        id = c.getString(c.getColumnIndexOrThrow("id")),
                        idempotencyKey = c.getString(c.getColumnIndexOrThrow("idempotency_key")),
                        operationType = c.getString(c.getColumnIndexOrThrow("operation_type")),
                        payloadJson = c.getString(c.getColumnIndexOrThrow("payload_json")),
                        relatedSmsId = c.getString(c.getColumnIndexOrThrow("related_sms_id")),
                        status = OutboxStatus.valueOf(c.getString(c.getColumnIndexOrThrow("status"))),
                        attempts = c.getInt(c.getColumnIndexOrThrow("attempts")),
                        lastError = c.getString(c.getColumnIndexOrThrow("last_error")),
                        createdAtMs = c.getLong(c.getColumnIndexOrThrow("created_at_ms"))
                    )
                )
            }
        }
        return list
    }

    override fun markOutboxSynced(id: String) {
        var relatedSms: String? = null
        readableDatabase.rawQuery("SELECT related_sms_id FROM sync_outbox WHERE id = ?", arrayOf(id)).use { c ->
            if (c.moveToFirst()) relatedSms = c.getString(0)
        }
        val cv = ContentValues().apply { put("status", OutboxStatus.SYNCED.name) }
        writableDatabase.update("sync_outbox", cv, "id = ?", arrayOf(id))
        relatedSms?.let { markSmsStatus(it, LocalSmsStatus.SYNCED) }
    }

    override fun markOutboxAttemptFailed(id: String, error: String) {
        writableDatabase.execSQL(
            "UPDATE sync_outbox SET status = ?, attempts = attempts + 1, last_error = ? WHERE id = ?",
            arrayOf(OutboxStatus.FAILED.name, error.take(240), id)
        )
    }

    override fun getLastReconciledDate(): String? {
        readableDatabase.rawQuery("SELECT v FROM kv_state WHERE k = 'last_reconciled_date'", null).use { c ->
            return if (c.moveToFirst()) c.getString(0) else null
        }
    }

    override fun setLastReconciledDate(dateStr: String) {
        val cv = ContentValues().apply {
            put("k", "last_reconciled_date")
            put("v", dateStr)
        }
        writableDatabase.insertWithOnConflict("kv_state", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    private fun readSmsCursor(c: android.database.Cursor): PendingSmsItem =
        PendingSmsItem(
            id = c.getString(c.getColumnIndexOrThrow("id")),
            dedupeKey = c.getString(c.getColumnIndexOrThrow("dedupe_key")),
            fallbackFingerprint = c.getString(c.getColumnIndexOrThrow("fallback_fingerprint")),
            direction = SmsDirection.valueOf(c.getString(c.getColumnIndexOrThrow("direction"))),
            amount = c.getString(c.getColumnIndexOrThrow("amount")),
            accountSuffix = c.getString(c.getColumnIndexOrThrow("account_suffix")),
            bankCode = c.getString(c.getColumnIndexOrThrow("bank_code")),
            upiRef = c.getString(c.getColumnIndexOrThrow("upi_ref")),
            counterpartyVpa = c.getString(c.getColumnIndexOrThrow("counterparty_vpa")),
            merchant = c.getString(c.getColumnIndexOrThrow("merchant")),
            balanceAfter = c.getString(c.getColumnIndexOrThrow("balance_after")),
            txMode = c.getString(c.getColumnIndexOrThrow("tx_mode")),
            dateStr = c.getString(c.getColumnIndexOrThrow("date_str")),
            timeStr = c.getString(c.getColumnIndexOrThrow("time_str")),
            occurredAtIso = c.getString(c.getColumnIndexOrThrow("occurred_at_iso")),
            isRefundOrReversal = c.getInt(c.getColumnIndexOrThrow("is_refund")) == 1,
            redactedPreview = c.getString(c.getColumnIndexOrThrow("redacted_preview")),
            status = LocalSmsStatus.valueOf(c.getString(c.getColumnIndexOrThrow("status"))),
            createdAtMs = c.getLong(c.getColumnIndexOrThrow("created_at_ms"))
        )
}
