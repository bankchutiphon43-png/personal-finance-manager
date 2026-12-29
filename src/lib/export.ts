import * as XLSX from "xlsx";
import { formatThaiDate } from "@/lib/format";
import type { Account, Category, Transaction } from "@/types/finance";

const TYPE_LABEL: Record<Transaction["type"], string> = {
  income: "รายรับ",
  expense: "รายจ่าย",
  transfer: "โอนเงิน",
};

function buildRows(
  transactions: Transaction[],
  accountMap: Map<string, Account>,
  categoryMap: Map<string, Category>
) {
  return transactions.map((tx) => ({
    วันที่: formatThaiDate(tx.transaction_date),
    วันที่มาตรฐาน: tx.transaction_date,
    ประเภท: TYPE_LABEL[tx.type],
    ชื่อรายการ: tx.title,
    ผู้ที่เกี่ยวข้อง: tx.person_name || "-",
    หมวดหมู่: tx.type === "transfer" ? "โอนเงินระหว่างบัญชี" : categoryMap.get(tx.category_id ?? "")?.name || "-",
    บัญชีต้นทาง: accountMap.get(tx.account_id)?.name || "-",
    บัญชีปลายทาง: tx.to_account_id ? accountMap.get(tx.to_account_id)?.name || "-" : "-",
    "จำนวนเงิน (บาท)": tx.amount,
    หมายเหตุ: tx.note || "",
  }));
}

export function exportTransactionsToCSV(
  transactions: Transaction[],
  accountMap: Map<string, Account>,
  categoryMap: Map<string, Category>,
  filename = "financial-report.csv"
) {
  const rows = buildRows(transactions, accountMap, categoryMap);
  const headers =
    rows.length > 0
      ? Object.keys(rows[0])
      : ["วันที่", "วันที่มาตรฐาน", "ประเภท", "ชื่อรายการ", "ผู้ที่เกี่ยวข้อง", "หมวดหมู่", "บัญชีต้นทาง", "บัญชีปลายทาง", "จำนวนเงิน (บาท)", "หมายเหตุ"];

  const escapeCsv = (val: unknown) => {
    const str = String(val ?? "");
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCsv).join(","),
    ...rows.map((r) => headers.map((h) => escapeCsv(r[h as keyof typeof r])).join(",")),
  ];

  // UTF-8 BOM ensures Thai text opens cleanly in Microsoft Excel
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportTransactionsToExcel(
  transactions: Transaction[],
  accountMap: Map<string, Account>,
  categoryMap: Map<string, Category>,
  summary: { periodLabel: string; income: number; expense: number; net: number },
  filename = "financial-report.xlsx"
) {
  const wb = XLSX.utils.book_new();

  // Summary Sheet
  const summarySheet = XLSX.utils.json_to_sheet([
    { รายการ: "ช่วงเวลารายงาน", ค่า: summary.periodLabel },
    { รายการ: "รายรับรวม (บาท)", ค่า: summary.income },
    { รายการ: "รายจ่ายรวม (บาท)", ค่า: summary.expense },
    { รายการ: "คงเหลือสุทธิ (บาท)", ค่า: summary.net },
    { รายการ: "จำนวนธุรกรรมทั้งหมด", ค่า: transactions.length },
  ]);
  XLSX.utils.book_append_sheet(wb, summarySheet, "สรุปภาพรวม");

  // Transactions Sheet
  const rows = buildRows(transactions, accountMap, categoryMap);
  const txSheet = XLSX.utils.json_to_sheet(
    rows.length > 0
      ? rows
      : [{ วันที่: "-", ประเภท: "-", ชื่อรายการ: "ไม่มีรายการในช่วงเวลานี้", "จำนวนเงิน (บาท)": 0 }]
  );
  XLSX.utils.book_append_sheet(wb, txSheet, "รายการธุรกรรม");

  XLSX.writeFile(wb, filename);
}
