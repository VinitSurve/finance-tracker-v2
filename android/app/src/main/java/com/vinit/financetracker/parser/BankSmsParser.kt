package com.vinit.financetracker.parser

import java.math.BigDecimal
import java.math.RoundingMode
import java.security.MessageDigest

enum class SmsDirection {
    CREDIT, DEBIT, UNKNOWN
}

enum class SmsParseStatus {
    PENDING_CONFIRMATION,
    FAILED_TXN,
    OTP_REJECTED,
    PROMO_REJECTED,
    BALANCE_ONLY_REJECTED,
    UNKNOWN_FORMAT
}

data class BankRule(
    val bankCode: String,
    val knownAccountSuffixMap: Map<String, String> = mapOf("139" to "0139")
)

data class ParsedBankSms(
    val isEligible: Boolean,
    val status: SmsParseStatus,
    val direction: SmsDirection,
    val amount: String?,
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
    val dedupeKey: String,
    val fallbackFingerprint: String,
    val redactedPreview: String,
    val rejectionReason: String? = null
)

object BankSmsParser {
    private val defaultRules = listOf(
        BankRule("JKSBL"),
        BankRule("JSBL")
    )

    private val otpPatterns = listOf(
        Regex("\\botp\\b", RegexOption.IGNORE_CASE),
        Regex("\\bone[\\s-]?time[\\s-]?password\\b", RegexOption.IGNORE_CASE),
        Regex("\\bverification code\\b", RegexOption.IGNORE_CASE),
        Regex("\\bdo not share\\b.*\\bcode\\b", RegexOption.IGNORE_CASE),
        Regex("\\bvalid for \\d+\\s*(min|mins|minutes|sec|seconds)\\b", RegexOption.IGNORE_CASE)
    )

    private val promoPatterns = listOf(
        Regex("\\bpre[-\\s]?approved\\b", RegexOption.IGNORE_CASE),
        Regex("\\bapply now\\b", RegexOption.IGNORE_CASE),
        Regex("\\boffer valid\\b", RegexOption.IGNORE_CASE),
        Regex("\\bwin upto\\b", RegexOption.IGNORE_CASE),
        Regex("\\bcashback offer\\b", RegexOption.IGNORE_CASE),
        Regex("\\bcongratulations\\b.*\\bloan\\b", RegexOption.IGNORE_CASE),
        Regex("\\bget up to\\b.*\\bcredit\\b", RegexOption.IGNORE_CASE),
        Regex("\\bshop now\\b", RegexOption.IGNORE_CASE),
        Regex("\\bunsubscribe\\b", RegexOption.IGNORE_CASE)
    )

    private val failedPatterns = listOf(
        Regex("\\b(failed|declined|unsuccessful|could not be processed|timed out|rejected|cancelled|canceled)\\b", RegexOption.IGNORE_CASE),
        Regex("\\breversed due to failure\\b", RegexOption.IGNORE_CASE)
    )

    private val refundPatterns = listOf(
        Regex("\\b(refund|refunded|reversal|reversed|cashback credited)\\b", RegexOption.IGNORE_CASE)
    )

    private val balanceOnlyPatterns = listOf(
        Regex("^(?:your\\s+)?(?:avail(?:able)?|net|clear|current)\\s*bal(?:ance)?\\s*(?:in|for|of)?", RegexOption.IGNORE_CASE)
    )

    private val movementVerbRegex = Regex(
        "\\b(is\\s+credited|has\\s+been\\s+credited|credited\\s+(?:for|by|with)|is\\s+debited|has\\s+been\\s+debited|debited\\s+(?:for|by|with))\\b",
        RegexOption.IGNORE_CASE
    )

    private val acctCreditedRegex = Regex(
        "\\b(?:a/c(?:\\s*no\\.?)?|account)\\b.{0,60}?\\b(?:is|has\\s+been)\\s+credited\\b",
        RegexOption.IGNORE_CASE
    )

    private val acctDebitedRegex = Regex(
        "\\b(?:a/c(?:\\s*no\\.?)?|account)\\b.{0,60}?\\b(?:is|has\\s+been)\\s+debited\\b",
        RegexOption.IGNORE_CASE
    )

    private val amountRegex = Regex(
        "\\b(?:credited|debited)\\s+(?:for|by|with)\\s+(?:Rs\\.?|INR|Rupees?)\\s*([0-9][0-9,]*(?:\\.\\d{1,2})?)",
        RegexOption.IGNORE_CASE
    )

    private val balanceRegex = Regex(
        "\\b(?:net|avail(?:able)?|clear)\\s*bal(?:ance)?\\s*(?:is|:)?\\s*(?:Rs\\.?|INR|Rupees?)\\s*([0-9][0-9,]*(?:\\.\\d{1,2})?)",
        RegexOption.IGNORE_CASE
    )

    private val accountSuffixRegex = Regex(
        "(?:a/c(?:\\s*no\\.?)?|account)\\s*(?:[a-z]+/)?[xX*]*(\\d{3,4})\\b",
        RegexOption.IGNORE_CASE
    )

    private val bankCodeRegex = Regex("-\\s*([A-Z]{3,10})(?:\\s+BANK)?\\s*$", RegexOption.IGNORE_CASE)
    private val dateTimeRegex = Regex("\\bon\\s+(\\d{2}[-/]\\d{2}[-/]\\d{2,4})(?:\\s+(\\d{2}:\\d{2}(?::\\d{2})?))?", RegexOption.IGNORE_CASE)
    private val vpaRegex = Regex("\\bVPA\\s+([a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+)", RegexOption.IGNORE_CASE)
    private val upiRefNoRegex = Regex("\\bUPI\\s*Ref\\s*(?:no\\.?|number|#)?\\s*[:\\-]?\\s*(\\d{8,20})\\b", RegexOption.IGNORE_CASE)
    private val upiSlashRegex = Regex("\\bUPI/(DR|CR)/(\\d{8,20})/([^/]+)/", RegexOption.IGNORE_CASE)
    private val transferModeRegex = Regex("\\bby\\s+Transfer\\b", RegexOption.IGNORE_CASE)

    fun parse(
        rawMessage: String,
        sender: String? = null,
        rules: List<BankRule> = defaultRules
    ): ParsedBankSms {
        val normalized = rawMessage.replace(Regex("\\s+"), " ").trim()
        val redacted = redact(normalized)

        fun rejected(status: SmsParseStatus, reason: String): ParsedBankSms = ParsedBankSms(
            isEligible = false,
            status = status,
            direction = SmsDirection.UNKNOWN,
            amount = null,
            accountSuffix = extractAccountSuffix(normalized, rules),
            bankCode = extractBankCode(normalized) ?: sender?.uppercase(),
            upiRef = null,
            counterpartyVpa = null,
            merchant = null,
            balanceAfter = null,
            txMode = null,
            dateStr = null,
            timeStr = null,
            occurredAtIso = null,
            isRefundOrReversal = false,
            dedupeKey = "REJ:$status:${sha256(normalized)}",
            fallbackFingerprint = sha256("REJ|$normalized"),
            redactedPreview = redacted,
            rejectionReason = reason
        )

        if (normalized.isEmpty()) return rejected(SmsParseStatus.UNKNOWN_FORMAT, "Empty SMS body")
        if (otpPatterns.any { it.containsMatchIn(normalized) }) {
            return rejected(SmsParseStatus.OTP_REJECTED, "OTP message ignored")
        }
        if (promoPatterns.any { it.containsMatchIn(normalized) }) {
            return rejected(SmsParseStatus.PROMO_REJECTED, "Promotional message ignored")
        }
        if (failedPatterns.any { it.containsMatchIn(normalized) }) {
            return rejected(SmsParseStatus.FAILED_TXN, "Failed or declined transaction ignored")
        }
        if (!movementVerbRegex.containsMatchIn(normalized) && balanceOnlyPatterns.any { it.containsMatchIn(normalized) }) {
            return rejected(SmsParseStatus.BALANCE_ONLY_REJECTED, "Balance-only alert ignored")
        }

        val hasCredit = acctCreditedRegex.containsMatchIn(normalized)
        val hasDebit = acctDebitedRegex.containsMatchIn(normalized)
        val direction = when {
            hasCredit && !hasDebit -> SmsDirection.CREDIT
            hasDebit && !hasCredit -> SmsDirection.DEBIT
            hasCredit && hasDebit -> {
                val cIdx = acctCreditedRegex.find(normalized)?.range?.first ?: Int.MAX_VALUE
                val dIdx = acctDebitedRegex.find(normalized)?.range?.first ?: Int.MAX_VALUE
                if (cIdx < dIdx) SmsDirection.CREDIT else SmsDirection.DEBIT
            }
            else -> SmsDirection.UNKNOWN
        }

        if (direction == SmsDirection.UNKNOWN) {
            return rejected(SmsParseStatus.UNKNOWN_FORMAT, "Could not determine account credit/debit direction")
        }

        val amount = extractMoney(normalized, amountRegex)
            ?: return rejected(SmsParseStatus.UNKNOWN_FORMAT, "Could not extract currency-anchored amount")

        val accountSuffix = extractAccountSuffix(normalized, rules)
        val bankCode = extractBankCode(normalized) ?: sender?.uppercase()
        val balanceAfter = extractMoney(normalized, balanceRegex)

        val dtMatch = dateTimeRegex.find(normalized)
        val dateStr = dtMatch?.groupValues?.getOrNull(1)?.takeIf { it.isNotEmpty() }
        val timeStr = dtMatch?.groupValues?.getOrNull(2)?.takeIf { it.isNotEmpty() }
        val occurredAtIso = parseIndianDateTime(dateStr, timeStr)

        val counterpartyVpa = vpaRegex.find(normalized)?.groupValues?.getOrNull(1)

        var upiRef: String? = null
        var merchant: String? = null
        var txMode: String? = null

        upiRefNoRegex.find(normalized)?.let {
            upiRef = it.groupValues[1]
            txMode = "UPI"
        }

        upiSlashRegex.find(normalized)?.let {
            if (upiRef == null) upiRef = it.groupValues[2]
            merchant = it.groupValues[3].trim()
        }

        if (transferModeRegex.containsMatchIn(normalized)) {
            txMode = "TRANSFER"
        } else if (txMode == null && upiRef != null) {
            txMode = "UPI"
        }

        val isRefund = refundPatterns.any { it.containsMatchIn(normalized) }

        val dedupeKey = if (upiRef != null) {
            "${accountSuffix ?: "NA"}|${direction.name}|$amount|$upiRef"
        } else {
            "NO_REF|${accountSuffix ?: "NA"}|${direction.name}|$amount|${dateStr ?: "NA"}|${timeStr ?: "NA"}|${counterpartyVpa ?: merchant ?: "NA"}"
        }

        val fallbackFingerprint = sha256(
            "${accountSuffix ?: "NA"}|${direction.name}|$amount|${upiRef ?: ""}|${dateStr ?: ""}|${timeStr ?: ""}|${counterpartyVpa ?: ""}|${merchant ?: ""}"
        )

        return ParsedBankSms(
            isEligible = true,
            status = SmsParseStatus.PENDING_CONFIRMATION,
            direction = direction,
            amount = amount,
            accountSuffix = accountSuffix,
            bankCode = bankCode,
            upiRef = upiRef,
            counterpartyVpa = counterpartyVpa,
            merchant = merchant,
            balanceAfter = balanceAfter,
            txMode = txMode,
            dateStr = dateStr,
            timeStr = timeStr,
            occurredAtIso = occurredAtIso,
            isRefundOrReversal = isRefund,
            dedupeKey = dedupeKey,
            fallbackFingerprint = fallbackFingerprint,
            redactedPreview = redacted
        )
    }

    fun redact(raw: String): String =
        raw.replace(Regex("\\b([X*x]{4,}|[0-9]{6,})([0-9]{3,4})\\b"), "XXXX$2")
            .replace(Regex("\\b\\d{8,}(\\d{4})\\b"), "****$1")
            .take(240)

    private fun extractMoney(text: String, regex: Regex): String? {
        val raw = regex.find(text)?.groupValues?.getOrNull(1)?.replace(",", "")?.trim() ?: return null
        return runCatching {
            BigDecimal(raw).setScale(2, RoundingMode.HALF_UP).toPlainString()
        }.getOrNull()
    }

    private fun extractAccountSuffix(text: String, rules: List<BankRule>): String? {
        val digits = accountSuffixRegex.find(text)?.groupValues?.getOrNull(1) ?: return null
        for (rule in rules) {
            rule.knownAccountSuffixMap[digits]?.let { return it }
        }
        return digits
    }

    private fun extractBankCode(text: String): String? =
        bankCodeRegex.find(text)?.groupValues?.getOrNull(1)?.uppercase()

    private fun parseIndianDateTime(dateStr: String?, timeStr: String?): String? {
        if (dateStr == null) return null
        val m = Regex("^(\\d{2})[-/](\\d{2})[-/](\\d{2,4})$").find(dateStr) ?: return null
        val day = m.groupValues[1]
        val month = m.groupValues[2]
        val yearRaw = m.groupValues[3]
        val year = if (yearRaw.length == 2) "20$yearRaw" else yearRaw
        val time = when {
            timeStr == null -> "00:00:00"
            Regex("^\\d{2}:\\d{2}$").matches(timeStr) -> "$timeStr:00"
            Regex("^\\d{2}:\\d{2}:\\d{2}$").matches(timeStr) -> timeStr
            else -> "00:00:00"
        }
        return "$year-${month}-${day}T$time+05:30"
    }

    private fun sha256(input: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }
}
