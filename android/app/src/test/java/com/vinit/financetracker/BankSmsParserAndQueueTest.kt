package com.vinit.financetracker

import com.vinit.financetracker.data.*
import com.vinit.financetracker.parser.BankSmsParser
import com.vinit.financetracker.parser.SmsDirection
import com.vinit.financetracker.parser.SmsParseStatus
import com.vinit.financetracker.work.ReconciliationScheduler
import org.junit.Assert.*
import org.junit.Test
import java.time.ZonedDateTime

class BankSmsParserAndQueueTest {

    @Test
    fun formatA_creditUpiDebitSender() {
        val sms = "Your a/c no. XXXXXXXXXXX0139 is credited for Rs.80.00 on 19-12-2026 13:16:07 and debited from VPA ny89819@okaxis (UPI Ref no 226000323881)-JKSBL"
        val p = BankSmsParser.parse(sms)
        assertTrue(p.isEligible)
        assertEquals(SmsDirection.CREDIT, p.direction)
        assertEquals("80.00", p.amount)
        assertEquals("0139", p.accountSuffix)
        assertEquals("19-12-2026", p.dateStr)
        assertEquals("13:16:07", p.timeStr)
        assertEquals("ny89819@okaxis", p.counterpartyVpa)
        assertEquals("226000323881", p.upiRef)
        assertEquals("JKSBL", p.bankCode)
    }

    @Test
    fun formatB_creditUpiDebitSender() {
        val sms = "Your a/c no. XXXXXXXXXXX0139 is credited for Rs.40.00 on 19-12-2026 13:17:21 and debited from VPA gaurswapnil761@okicici (UPI Ref no 635317597068)-JKSBL"
        val p = BankSmsParser.parse(sms)
        assertTrue(p.isEligible)
        assertEquals(SmsDirection.CREDIT, p.direction)
        assertEquals("40.00", p.amount)
        assertEquals("gaurswapnil761@okicici", p.counterpartyVpa)
        assertEquals("635317597068", p.upiRef)
        assertEquals("0139", p.accountSuffix)
    }

    @Test
    fun formatC_bankDebitUpiCreditRecipient() {
        val sms = "Your a/c no. XXXXXXXXXXX0139 is debited for Rs.500.00 on 19-12-2026 13:19:27 and credited to VPA gpay-12197306070@okbizaxis (UPI Ref no 635328591378)-JKSBL"
        val p = BankSmsParser.parse(sms)
        assertTrue(p.isEligible)
        assertEquals(SmsDirection.DEBIT, p.direction)
        assertEquals("500.00", p.amount)
        assertEquals("gpay-12197306070@okbizaxis", p.counterpartyVpa)
        assertEquals("635328591378", p.upiRef)
        assertEquals("0139", p.accountSuffix)
    }

    @Test
    fun formatD_bankDebitTransferWithBalanceAndHelplinePhone() {
        val sms = "Ur A/c SB/XXXXX139 has been debited by Rs 55.00 by Transfer. Net bal is Rs 2533.84. UPI/DR/635305368627/CHIRAG MEDICAL /YESB/001425000000051/UPI. If not you, call 1800225381-JSBL BANK"
        val p = BankSmsParser.parse(sms)
        assertTrue(p.isEligible)
        assertEquals(SmsDirection.DEBIT, p.direction)
        assertEquals("55.00", p.amount)
        assertNotEquals("1800225381.00", p.amount)
        assertEquals("0139", p.accountSuffix)
        assertEquals("2533.84", p.balanceAfter)
        assertEquals("TRANSFER", p.txMode)
        assertEquals("635305368627", p.upiRef)
        assertEquals("CHIRAG MEDICAL", p.merchant)
        assertEquals("JSBL", p.bankCode)
    }

    @Test
    fun caseInsensitiveAndRupeesVariant() {
        val sms = "your account XXXXX0139 has been DEBITED with Rupees 120 on 20-12-2026 08:30:00 credited to VPA tea@okaxis (UPI Ref no 123456789012)-JKSBL"
        val p = BankSmsParser.parse(sms)
        assertTrue(p.isEligible)
        assertEquals(SmsDirection.DEBIT, p.direction)
        assertEquals("120.00", p.amount)
    }

    @Test
    fun rejectsOtpPromoBalanceOnlyFailedAndUnknown() {
        assertEquals(SmsParseStatus.OTP_REJECTED, BankSmsParser.parse("654321 is your OTP for Rs.500.00 txn. Do not share verification code.").status)
        assertEquals(SmsParseStatus.PROMO_REJECTED, BankSmsParser.parse("Pre-approved loan of Rs.1,00,000! Apply now!").status)
        assertEquals(SmsParseStatus.BALANCE_ONLY_REJECTED, BankSmsParser.parse("Available balance in A/c XXXX0139 is Rs.2533.84.-JKSBL").status)
        assertEquals(SmsParseStatus.FAILED_TXN, BankSmsParser.parse("Your a/c XXXX0139 debit of Rs.100.00 FAILED due to timeout.").status)
        assertEquals(SmsParseStatus.UNKNOWN_FORMAT, BankSmsParser.parse("Let's meet for lunch at 1pm").status)
    }

    @Test
    fun detectsRefundAndRedactsSensitiveNumbers() {
        val sms = "Your a/c no. XXXXXXXXXXX0139 is credited for Rs.55.00 on 20-12-2026 11:00:00 refund from VPA shop@okaxis (UPI Ref no 990011223344)-JKSBL"
        val p = BankSmsParser.parse(sms)
        assertTrue(p.isEligible)
        assertTrue(p.isRefundOrReversal)
        assertFalse(p.redactedPreview.contains("XXXXXXXXXXX0139"))
        assertTrue(p.redactedPreview.contains("XXXX0139"))
    }

    @Test
    fun duplicatePreventionAndIdempotentOfflineQueue() {
        val store = InMemoryPendingStore()
        val parsed = BankSmsParser.parse(
            "Your a/c no. XXXXXXXXXXX0139 is debited for Rs.500.00 on 19-12-2026 13:19:27 and credited to VPA gpay-12197306070@okbizaxis (UPI Ref no 635328591378)-JKSBL"
        )
        val first = store.insertSmsIfUnique(parsed)
        val second = store.insertSmsIfUnique(parsed)
        assertNotNull(first)
        assertNull(second)
        assertEquals(1, store.getPendingSms().size)

        val op = OutboxOperation(
            id = "op-1",
            idempotencyKey = "idem-1",
            operationType = "POST_TRANSACTION",
            payloadJson = "{}",
            relatedSmsId = first!!.id,
            status = OutboxStatus.PENDING,
            attempts = 0,
            lastError = null,
            createdAtMs = 1000L
        )
        assertTrue(store.enqueueOutbox(op))
        assertFalse(store.enqueueOutbox(op)) // idempotent!
        store.markOutboxSynced("op-1")
        assertTrue(store.getPendingOutbox().isEmpty())
        assertEquals(LocalSmsStatus.SYNCED, store.getSmsById(first.id)?.status)
    }

    @Test
    fun computesDelayTo815PmIstCorrectly() {
        val before = ZonedDateTime.of(2026, 12, 20, 19, 15, 0, 0, ReconciliationScheduler.IST_ZONE)
        assertEquals(60L, ReconciliationScheduler.computeDelayMinutesToNext815Pm(before))

        val after = ZonedDateTime.of(2026, 12, 20, 21, 15, 0, 0, ReconciliationScheduler.IST_ZONE)
        assertEquals(23 * 60L, ReconciliationScheduler.computeDelayMinutesToNext815Pm(after))
    }
}
