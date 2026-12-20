import Decimal from "decimal.js";

Decimal.set({
  precision: 20,
  rounding: Decimal.ROUND_HALF_UP,
});

export type MoneyInput = Decimal | string | number | null | undefined;

export function money(value: MoneyInput): Decimal {
  if (value === null || value === undefined || value === "") {
    return new Decimal(0).toDecimalPlaces(2);
  }
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function addMoney(...values: MoneyInput[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(money(v)), new Decimal(0)).toDecimalPlaces(2);
}

export function subMoney(a: MoneyInput, b: MoneyInput): Decimal {
  return money(a).minus(money(b)).toDecimalPlaces(2);
}

export function mulMoney(a: MoneyInput, factor: string | number | Decimal): Decimal {
  return money(a).times(new Decimal(factor)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function moneyStr(value: MoneyInput): string {
  return money(value).toFixed(2);
}

/**
 * Formats an amount in India-friendly numbering (₹1,23,456.78) without float precision loss.
 */
export function formatINR(value: MoneyInput, opts?: { showSign?: boolean }): string {
  const dec = money(value);
  const isNeg = dec.isNegative();
  const absStr = dec.abs().toFixed(2);
  const [intPart = "0", fracPart = "00"] = absStr.split(".");

  // Indian grouping: last 3 digits, then groups of 2
  let groupedInt = intPart;
  if (intPart.length > 3) {
    const last3 = intPart.slice(-3);
    const rest = intPart.slice(0, -3);
    const restGrouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    groupedInt = `${restGrouped},${last3}`;
  }

  const sign = isNeg ? "-" : opts?.showSign && dec.gt(0) ? "+" : "";
  return `${sign}₹${groupedInt}.${fracPart}`;
}

/**
 * Formats a date or ISO timestamp as DD MMM YYYY in Asia/Kolkata.
 */
export function formatDateIN(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return String(input);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).formatToParts(d);
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  return `${day} ${month} ${year}`;
}

export function formatDateTimeIN(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return String(input);
  const datePart = formatDateIN(d);
  const timePart = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
  return `${datePart}, ${timePart}`;
}

export function todayIST(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

/**
 * Distributes total evenly across participantCount (index 0 = user if included)
 * with exact paise rounding so the sum ALWAYS equals total.
 */
export function computeEqualSplit(total: MoneyInput, participantCount: number): Decimal[] {
  if (participantCount <= 0) throw new Error("Participant count must be positive");
  const totalPaise = money(total).times(100).round().toNumber();
  const base = Math.floor(totalPaise / participantCount);
  const remainder = totalPaise % participantCount;

  const shares: Decimal[] = [];
  for (let i = 0; i < participantCount; i++) {
    const paise = base + (i < remainder ? 1 : 0);
    shares.push(new Decimal(paise).div(100).toDecimalPlaces(2));
  }
  return shares;
}

/**
 * Computes percentage splits ensuring percentages sum to 100 and exact paise sum equals total.
 */
export function computePercentageSplit(total: MoneyInput, percentages: number[]): Decimal[] {
  const sumPct = percentages.reduce((a, b) => a + b, 0);
  if (Math.abs(sumPct - 100) > 0.01) {
    throw new Error(`Percentages must sum to 100 (got ${sumPct})`);
  }
  const totalDec = money(total);
  const shares = percentages.map((pct) =>
    totalDec.times(pct).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
  );
  const diff = totalDec.minus(addMoney(...shares));
  if (!diff.isZero() && shares.length > 0) {
    shares[0] = shares[0]!.plus(diff).toDecimalPlaces(2);
  }
  return shares;
}
