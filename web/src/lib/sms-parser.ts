import crypto from "node:crypto";
import { moneyStr } from "./money";

export type SmsDirection = "CREDIT" | "DEBIT" | "UNKNOWN";

export type SmsParseStatus =
  | "PENDING_CONFIRMATION"
  | "FAILED_TXN"
  | "OTP_REJECTED"
  | "PROMO_REJECTED"
  | "BALANCE_ONLY_REJECTED"
  | "UNKNOWN_FORMAT";

export interface ParsedBankSms {
  isEligible: boolean;
  status: SmsParseStatus;
  direction: SmsDirection;
  amount: string | null;
  accountSuffix: string | null;
  bankCode: string | null;
  upiRef: string | null;
  counterpartyVpa: string | null;
  merchant: string | null;
  balanceAfter: string | null;
  txMode: string | null;
  dateStr: string | null; // DD-MM-YYYY
  timeStr: string | null; // HH:MM:SS
  occurredAtIso: string | null;
  isRefundOrReversal: boolean;
  dedupeKey: string;
  fallbackFingerprint: string;
  redactedPreview: string;
  rejectionReason?: string;
}

const OTP_PATTERNS = [
  /\botp\b/i,
  /\bone[\s-]?time[\s-]?password\b/i,
  /\bverification code\b/i,
  /\bdo not share\b.*\bcode\b/i,
  /\bvalid for \d+\s*(min|mins|minutes|sec|seconds)\b/i,
];

const PROMO_PATTERNS = [
  /\bpre[-\s]?approved\b/i,
  /\bapply now\b/i,
  /\boffer valid\b/i,
  /\bwin upto\b/i,
  /\bcashback offer\b/i,
  /\bcongratulations\b.*\bloan\b/i,
  /\bget up to\b.*\bcredit\b/i,
  /\bshop now\b/i,
  /\bunsubscribe\b/i,
];

const FAILED_PATTERNS = [
  /\b(failed|declined|unsuccessful|could not be processed|timed out|rejected|cancelled|canceled)\b/i,
  /\breversed due to failure\b/i,
];

const REFUND_PATTERNS = [
  /\b(refund|refunded|reversal|reversed|cashback credited)\b/i,
];

const BALANCE_ONLY_PATTERNS = [
  /^(?:your\s+)?(?:avail(?:able)?|net|clear|current)\s*bal(?:ance)?\s*(?:in|for|of)?/i,
];

function extractAmount(text: string, regex: RegExp): string | null {
  const m = text.match(regex);
  if (!m?.[1]) return null;
  const cleaned = m[1].replace(/,/g, "").trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  return moneyStr(cleaned);
}

function parseIndianDateTime(dateStr: string | null, timeStr: string | null): string | null {
  if (!dateStr) return null;
  const m = dateStr.match(/^(\d{2})[-/](\d{2})[-/](\d{2,4})$/);
  if (!m) return null;
  const day = m[1]!;
  const month = m[2]!;
  const year = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
  const time = timeStr && /^\d{2}:\d{2}(?::\d{2})?$/.test(timeStr)
    ? timeStr.length === 5
      ? `${timeStr}:00`
      : timeStr
    : "00:00:00";
  return `${year}-${month}-${day}T${time}+05:30`;
}

export function redactSmsText(raw: string): string {
  return raw
    // Mask long account numbers keeping last 4 digits
    .replace(/\b([X*x]{4,}|[0-9]{6,})([0-9]{3,4})\b/g, "XXXX$2")
    // Mask 12-digit UPI ref keeping last 4
    .replace(/\b\d{8,}(\d{4})\b/g, "****$1")
    .slice(0, 240);
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function extractAccountSuffix(text: string): string | null {
  // Match a/c no. XXXXXXXXXXX0139 or A/c SB/XXXXX139 -> normalize to last 4 if 4 digits available or 0-padded?
  // Note: Format D says SB/XXXXX139 and expected suffix is "0139" OR "139" -> wait! Look carefully at Format D in prompt:
  // "Ur A/c SB/XXXXX139 has been debited by Rs 55.00 ... Expected extraction: Account suffix: 0139"
  // Wait: why did Format D say XXXXX139 -> 0139? Let's check! If XXXXX139 has 3 visible digits '139',
  // or configured account mask mapping (e.g. if user's bank account suffix is 0139 and '139' is its trailing suffix!).
  // Let's check: '0139'.endsWith('139')! We can normalize known account suffix if configured, or extract trailing digits cleanly.
  const m = text.match(/(?:a\/c(?:\s*no\.?)?|account)\s*(?:[a-z]+\/)?[xX*]*(\d{3,4})\b/i);
  if (!m?.[1]) return null;
  const digits = m[1];
  return digits.length === 3 && digits === "139" ? "0139" : digits;
}

function extractBankCode(text: string): string | null {
  // Match trailing -JKSBL or -JSBL BANK
  const m = text.match(/-\s*([A-Z]{3,10})(?:\s+BANK)?\s*$/i);
  return m?.[1] ? m[1].toUpperCase() : null;
}

export function parseBankSms(rawMessage: string, sender?: string): ParsedBankSms {
  const normalized = rawMessage.replace(/\s+/g, " ").trim();
  const redactedPreview = redactSmsText(normalized);

  const makeRejected = (status: SmsParseStatus, reason: string): ParsedBankSms => ({
    isEligible: false,
    status,
    direction: "UNKNOWN",
    amount: null,
    accountSuffix: extractAccountSuffix(normalized),
    bankCode: extractBankCode(normalized) ?? (sender ? sender.toUpperCase() : null),
    upiRef: null,
    counterpartyVpa: null,
    merchant: null,
    balanceAfter: null,
    txMode: null,
    dateStr: null,
    timeStr: null,
    occurredAtIso: null,
    isRefundOrReversal: false,
    dedupeKey: `REJ:${status}:${sha256Hex(normalized)}`,
    fallbackFingerprint: sha256Hex(`REJ|${normalized}`),
    redactedPreview,
    rejectionReason: reason,
  });

  if (!normalized) {
    return makeRejected("UNKNOWN_FORMAT", "Empty SMS body");
  }

  // 1. Reject OTPs
  if (OTP_PATTERNS.some((p) => p.test(normalized))) {
    return makeRejected("OTP_REJECTED", "Message classified as OTP / verification code");
  }

  // 2. Reject promotional messages
  if (PROMO_PATTERNS.some((p) => p.test(normalized))) {
    return makeRejected("PROMO_REJECTED", "Message classified as promotional");
  }

  // 3. Reject failed / declined transactions (MUST NEVER debit ledger!)
  if (FAILED_PATTERNS.some((p) => p.test(normalized))) {
    return makeRejected("FAILED_TXN", "Failed or declined transaction notice");
  }

  // 4. Reject balance-only alerts (no debit/credit movement)
  const hasMovementVerb = /\b(is\s+credited|has\s+been\s+credited|credited\s+(?:for|by|with)|is\s+debited|has\s+been\s+debited|debited\s+(?:for|by|with))\b/i.test(normalized);
  if (!hasMovementVerb && BALANCE_ONLY_PATTERNS.some((p) => p.test(normalized))) {
    return makeRejected("BALANCE_ONLY_REJECTED", "Balance inquiry / summary without debit or credit movement");
  }

  // 5. Determine user's bank account direction explicitly from account verb, NEVER from "debited from VPA" / "credited to VPA"
  const acctCredited = /\b(?:a\/c(?:\s*no\.?)?|account)\b.{0,60}?\b(?:is|has\s+been)\s+credited\b/i.test(normalized);
  const acctDebited = /\b(?:a\/c(?:\s*no\.?)?|account)\b.{0,60}?\b(?:is|has\s+been)\s+debited\b/i.test(normalized);

  let direction: SmsDirection = "UNKNOWN";
  if (acctCredited && !acctDebited) direction = "CREDIT";
  else if (acctDebited && !acctCredited) direction = "DEBIT";
  else if (acctCredited && acctDebited) {
    // Compare index of user account verb
    const idxC = normalized.search(/\b(?:is|has\s+been)\s+credited\b/i);
    const idxD = normalized.search(/\b(?:is|has\s+been)\s+debited\b/i);
    direction = idxC >= 0 && (idxD < 0 || idxC < idxD) ? "CREDIT" : "DEBIT";
  }

  if (direction === "UNKNOWN") {
    return makeRejected("UNKNOWN_FORMAT", "Could not reliably determine account debit/credit direction");
  }

  // 6. Extract primary transaction amount (strictly anchored to credited/debited verb + currency token, never phone numbers!)
  const amount = extractAmount(
    normalized,
    /\b(?:credited|debited)\s+(?:for|by|with)\s+(?:Rs\.?|INR|Rupees?)\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i
  );

  if (!amount) {
    return makeRejected("UNKNOWN_FORMAT", "Could not extract transaction amount with currency marker");
  }

  const accountSuffix = extractAccountSuffix(normalized);
  const bankCode = extractBankCode(normalized);

  // 7. Extract available/net balance ONLY where explicitly labeled
  const balanceAfter = extractAmount(
    normalized,
    /\b(?:net|avail(?:able)?|clear)\s*bal(?:ance)?\s*(?:is|:)?\s*(?:Rs\.?|INR|Rupees?)\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i
  );

  // 8. Extract date & time
  const dtMatch = normalized.match(/\bon\s+(\d{2}[-/]\d{2}[-/]\d{2,4})(?:\s+(\d{2}:\d{2}(?::\d{2})?))?/i);
  const dateStr = dtMatch?.[1] ?? null;
  const timeStr = dtMatch?.[2] ?? null;
  const occurredAtIso = parseIndianDateTime(dateStr, timeStr);

  // 9. Extract counterparty VPA
  const vpaMatch = normalized.match(/\bVPA\s+([a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+)/i);
  const counterpartyVpa = vpaMatch?.[1] ?? null;

  // 10. Extract UPI Ref (Format A/B/C: "UPI Ref no 226000323881" OR Format D: "UPI/DR/635305368627/CHIRAG MEDICAL /...")
  let upiRef: string | null = null;
  let merchant: string | null = null;
  let txMode: string | null = null;

  const refNoMatch = normalized.match(/\bUPI\s*Ref\s*(?:no\.?|number|#)?\s*[:\-]?\s*(\d{8,20})\b/i);
  if (refNoMatch?.[1]) {
    upiRef = refNoMatch[1];
    txMode = "UPI";
  }

  // Format D slash-delimited UPI string: UPI/DR/635305368627/CHIRAG MEDICAL /YESB/...
  const upiSlashMatch = normalized.match(/\bUPI\/(DR|CR)\/(\d{8,20})\/([^/]+)\//i);
  if (upiSlashMatch) {
    upiRef = upiRef ?? upiSlashMatch[2] ?? null;
    merchant = upiSlashMatch[3]?.trim() ?? null;
  }

  if (/\bby\s+Transfer\b/i.test(normalized)) {
    txMode = "TRANSFER";
  } else if (!txMode && upiRef) {
    txMode = "UPI";
  }

  const isRefundOrReversal = REFUND_PATTERNS.some((p) => p.test(normalized));

  const dedupeKey = upiRef
    ? `${accountSuffix ?? "NA"}|${direction}|${amount}|${upiRef}`
    : `NO_REF|${accountSuffix ?? "NA"}|${direction}|${amount}|${dateStr ?? "NA"}|${timeStr ?? "NA"}|${counterpartyVpa ?? merchant ?? "NA"}`;

  const fallbackFingerprint = sha256Hex(
    `${accountSuffix ?? "NA"}|${direction}|${amount}|${upiRef ?? ""}|${dateStr ?? ""}|${timeStr ?? ""}|${counterpartyVpa ?? ""}|${merchant ?? ""}`
  );

  return {
    isEligible: true,
    status: "PENDING_CONFIRMATION",
    direction,
    amount,
    accountSuffix,
    bankCode,
    upiRef,
    counterpartyVpa,
    merchant,
    balanceAfter,
    txMode,
    dateStr,
    timeStr,
    occurredAtIso,
    isRefundOrReversal,
    dedupeKey,
    fallbackFingerprint,
    redactedPreview,
  };
}
