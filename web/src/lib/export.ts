"use client";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDateIN, formatINR } from "./money";

export interface ExportTxnRow {
  effective_date: string;
  txn_type: string;
  description: string;
  merchant?: string | null;
  amount: string | number;
  personal_expense_amount?: string | number;
  family_funded_amount?: string | number;
  receivable_amount?: string | number;
  status: string;
  accounts?: { name?: string } | null;
  categories?: { name?: string } | null;
}

export function sanitizeCsvCell(val: unknown): string {
  const str = String(val ?? "");
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return /[",\n\r]/.test(formulaSafe)
    ? `"${formulaSafe.replace(/"/g, '""')}"`
    : formulaSafe;
}

export function downloadTransactionsCsv(rows: ExportTxnRow[], filename = "finance-tracker-ledger.csv") {
  const headers = [
    "Date",
    "Type",
    "Status",
    "Description",
    "Merchant",
    "Account",
    "Category",
    "Amount (INR)",
    "Personal Expense (INR)",
    "Family Funded (INR)",
    "Friend Receivable (INR)",
  ];

  const lines = [
    headers.join(","),
    ...rows.map((r) =>
      [
        formatDateIN(r.effective_date),
        r.txn_type,
        r.status,
        r.description,
        r.merchant ?? "",
        r.accounts?.name ?? "",
        r.categories?.name ?? "",
        r.amount,
        r.personal_expense_amount ?? "0.00",
        r.family_funded_amount ?? "0.00",
        r.receivable_amount ?? "0.00",
      ]
        .map(sanitizeCsvCell)
        .join(",")
    ),
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadAnalyticsPdf(
  rows: ExportTxnRow[],
  summary: {
    combinedBalance: string;
    income: string;
    personalSpending: string;
    familyFundedSpending: string;
    outstandingReceivables: string;
  },
  filename = "finance-tracker-report.pdf"
) {
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(16);
  doc.text("Finance Tracker 2.0 — Ledger Report", 14, 16);
  doc.setFontSize(10);
  doc.text(
    `Combined Balance: ${formatINR(summary.combinedBalance)} | Income: ${formatINR(summary.income)} | Personal: ${formatINR(summary.personalSpending)} | Family-Funded: ${formatINR(summary.familyFundedSpending)} | Receivables: ${formatINR(summary.outstandingReceivables)}`,
    14,
    24
  );

  autoTable(doc, {
    startY: 30,
    head: [["Date", "Type", "Description", "Account", "Category", "Amount", "Personal", "Family", "Status"]],
    body: rows.map((r) => [
      formatDateIN(r.effective_date),
      r.txn_type,
      r.description,
      r.accounts?.name ?? "-",
      r.categories?.name ?? "-",
      `INR ${Number(r.amount).toFixed(2)}`,
      `INR ${Number(r.personal_expense_amount ?? 0).toFixed(2)}`,
      `INR ${Number(r.family_funded_amount ?? 0).toFixed(2)}`,
      r.status,
    ]),
    styles: { fontSize: 8 },
  });

  doc.save(filename);
}
