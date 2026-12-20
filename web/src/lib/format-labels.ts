export type TxnDirectionFlow = "inflow" | "outflow" | "transfer" | "neutral";

export function formatTxnTypeLabel(
  txnType: string,
  metadata?: { funding_role?: string; exchange_leg?: string } | null
): string {
  switch (txnType) {
    case "INCOME":
      return "Income";
    case "EXPENSE":
      return "Personal Expense";
    case "INTERNAL_TRANSFER":
      return "Internal Transfer";
    case "FUNDED_PURCHASE":
      return metadata?.funding_role === "CONTRIBUTION"
        ? "Family Contribution"
        : "Family-Funded Purchase";
    case "CASH_UPI_EXCHANGE":
      return "Cash ↔ UPI Exchange";
    case "SHARED_EXPENSE":
      return "Shared Bill";
    case "FRIEND_REPAYMENT":
      return "Friend Repayment";
    case "REFUND":
      return "Refund";
    case "REVERSAL":
      return "Reversal";
    case "OPENING_BALANCE":
      return "Opening Snapshot";
    case "BALANCE_ADJUSTMENT":
      return "Balance Adjustment";
    case "DEBT_WRITEOFF":
      return "Debt Write-Off";
    default:
      return txnType.replace(/_/g, " ");
  }
}

export function getTxnFlow(
  txnType: string,
  metadata?: { funding_role?: string; exchange_leg?: string } | null
): TxnDirectionFlow {
  if (
    txnType === "INCOME" ||
    txnType === "FRIEND_REPAYMENT" ||
    txnType === "REFUND" ||
    txnType === "OPENING_BALANCE"
  ) {
    return "inflow";
  }
  if (txnType === "FUNDED_PURCHASE") {
    return metadata?.funding_role === "CONTRIBUTION" ? "inflow" : "outflow";
  }
  if (txnType === "INTERNAL_TRANSFER" || txnType === "CASH_UPI_EXCHANGE") {
    return "transfer";
  }
  if (txnType === "DEBT_WRITEOFF" || txnType === "BALANCE_ADJUSTMENT" || txnType === "REVERSAL") {
    return "neutral";
  }
  return "outflow";
}

export function sortAccountsCanonical<T extends { slug: string }>(accounts: T[]): T[] {
  const order: Record<string, number> = { bank: 0, wallet: 1, piggy_bank: 2 };
  return [...accounts].sort((a, b) => (order[a.slug] ?? 9) - (order[b.slug] ?? 9));
}
