import { describe, expect, it } from "vitest";
import { parseBankSms, redactSmsText } from "../sms-parser";

describe("Bank SMS Parser — Exact User Fixtures & Safety Cases", () => {
  it("Format A: parses credit with UPI debit sender correctly", () => {
    const sms =
      "Your a/c no. XXXXXXXXXXX0139 is credited for Rs.80.00 on 19-12-2026 13:16:07 and debited from VPA ny89819@okaxis (UPI Ref no 226000323881)-JKSBL";
    const parsed = parseBankSms(sms);

    expect(parsed.isEligible).toBe(true);
    expect(parsed.status).toBe("PENDING_CONFIRMATION");
    expect(parsed.direction).toBe("CREDIT");
    expect(parsed.amount).toBe("80.00");
    expect(parsed.accountSuffix).toBe("0139");
    expect(parsed.dateStr).toBe("19-12-2026");
    expect(parsed.timeStr).toBe("13:16:07");
    expect(parsed.counterpartyVpa).toBe("ny89819@okaxis");
    expect(parsed.upiRef).toBe("226000323881");
    expect(parsed.bankCode).toBe("JKSBL");
    expect(parsed.occurredAtIso).toBe("2026-12-19T13:16:07+05:30");
  });

  it("Format B: parses credit with another UPI VPA correctly", () => {
    const sms =
      "Your a/c no. XXXXXXXXXXX0139 is credited for Rs.40.00 on 19-12-2026 13:17:21 and debited from VPA gaurswapnil761@okicici (UPI Ref no 635317597068)-JKSBL";
    const parsed = parseBankSms(sms);

    expect(parsed.isEligible).toBe(true);
    expect(parsed.direction).toBe("CREDIT");
    expect(parsed.amount).toBe("40.00");
    expect(parsed.counterpartyVpa).toBe("gaurswapnil761@okicici");
    expect(parsed.upiRef).toBe("635317597068");
    expect(parsed.accountSuffix).toBe("0139");
    expect(parsed.bankCode).toBe("JKSBL");
  });

  it("Format C: parses bank debit with UPI credit recipient correctly", () => {
    const sms =
      "Your a/c no. XXXXXXXXXXX0139 is debited for Rs.500.00 on 19-12-2026 13:19:27 and credited to VPA gpay-12197306070@okbizaxis (UPI Ref no 635328591378)-JKSBL";
    const parsed = parseBankSms(sms);

    expect(parsed.isEligible).toBe(true);
    expect(parsed.direction).toBe("DEBIT");
    expect(parsed.amount).toBe("500.00");
    expect(parsed.counterpartyVpa).toBe("gpay-12197306070@okbizaxis");
    expect(parsed.upiRef).toBe("635328591378");
    expect(parsed.accountSuffix).toBe("0139");
    expect(parsed.bankCode).toBe("JKSBL");
  });

  it("Format D: parses debit transfer + slash UPI description + balance without misparsing helpline phone number", () => {
    const sms =
      "Ur A/c SB/XXXXX139 has been debited by Rs 55.00 by Transfer. Net bal is Rs 2533.84. UPI/DR/635305368627/CHIRAG MEDICAL /YESB/001425000000051/UPI. If not you, call 1800225381-JSBL BANK";
    const parsed = parseBankSms(sms);

    expect(parsed.isEligible).toBe(true);
    expect(parsed.direction).toBe("DEBIT");
    expect(parsed.amount).toBe("55.00");
    expect(parsed.amount).not.toBe("1800225381.00");
    expect(parsed.accountSuffix).toBe("0139");
    expect(parsed.balanceAfter).toBe("2533.84");
    expect(parsed.txMode).toBe("TRANSFER");
    expect(parsed.upiRef).toBe("635305368627");
    expect(parsed.merchant).toBe("CHIRAG MEDICAL");
    expect(parsed.bankCode).toBe("JSBL");
  });

  it("handles case-insensitive INR / Rupees / integer amounts / spacing variations", () => {
    const sms =
      "your a/c no. XXXXX0139 has been DEBITED with INR 1,250 on 20-12-2026 09:05:00 credited to VPA cafe@okaxis (UPI Ref No: 998877665544)-JKSBL";
    const parsed = parseBankSms(sms);
    expect(parsed.isEligible).toBe(true);
    expect(parsed.direction).toBe("DEBIT");
    expect(parsed.amount).toBe("1250.00");
    expect(parsed.upiRef).toBe("998877665544");
  });

  it("rejects OTP messages", () => {
    const otp =
      "123456 is your OTP for UPI transaction of Rs.500.00 on a/c XXXX0139. Do not share this verification code with anyone.";
    const parsed = parseBankSms(otp);
    expect(parsed.isEligible).toBe(false);
    expect(parsed.status).toBe("OTP_REJECTED");
  });

  it("rejects promotional messages", () => {
    const promo =
      "Congratulations! Pre-approved personal loan of Rs.2,00,000 waiting for your a/c XXXX0139. Apply now! Offer valid till Sunday.";
    const parsed = parseBankSms(promo);
    expect(parsed.isEligible).toBe(false);
    expect(parsed.status).toBe("PROMO_REJECTED");
  });

  it("rejects balance-only alerts", () => {
    const balOnly = "Available balance in your A/c XXXX0139 as on 19-12-2026 is Rs.2533.84.-JKSBL";
    const parsed = parseBankSms(balOnly);
    expect(parsed.isEligible).toBe(false);
    expect(parsed.status).toBe("BALANCE_ONLY_REJECTED");
  });

  it("rejects failed UPI transactions so no debit ledger entry can occur", () => {
    const failed =
      "Your a/c no. XXXXX0139 transaction of Rs.250.00 on 19-12-2026 has FAILED and could not be processed. UPI Ref no 112233445566-JKSBL";
    const parsed = parseBankSms(failed);
    expect(parsed.isEligible).toBe(false);
    expect(parsed.status).toBe("FAILED_TXN");
  });

  it("detects refund/reversal messages", () => {
    const refund =
      "Your a/c no. XXXXXXXXXXX0139 is credited for Rs.55.00 on 20-12-2026 10:00:00 towards refund reversal from VPA merchant@okaxis (UPI Ref no 778899001122)-JKSBL";
    const parsed = parseBankSms(refund);
    expect(parsed.isEligible).toBe(true);
    expect(parsed.direction).toBe("CREDIT");
    expect(parsed.isRefundOrReversal).toBe(true);
  });

  it("produces identical dedupe keys for duplicate SMS and redacts account numbers", () => {
    const sms =
      "Your a/c no. XXXXXXXXXXX0139 is debited for Rs.500.00 on 19-12-2026 13:19:27 and credited to VPA gpay-12197306070@okbizaxis (UPI Ref no 635328591378)-JKSBL";
    const first = parseBankSms(sms);
    const second = parseBankSms(sms);
    expect(first.dedupeKey).toBe(second.dedupeKey);
    expect(first.fallbackFingerprint).toBe(second.fallbackFingerprint);

    const redacted = redactSmsText(sms);
    expect(redacted).not.toContain("XXXXXXXXXXX0139");
    expect(redacted).toContain("XXXX0139");
  });

  it("handles malformed or unknown messages safely", () => {
    const malformed = "Hey bro, call me when you reach the station!";
    const parsed = parseBankSms(malformed);
    expect(parsed.isEligible).toBe(false);
    expect(parsed.status).toBe("UNKNOWN_FORMAT");
  });
});
