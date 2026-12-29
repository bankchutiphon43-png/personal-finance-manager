import { roundMoney } from "@/lib/format";
import type { MonthlyBill, Transaction } from "@/types/finance";

export interface EnrichedMonthlyBill {
  bill: MonthlyBill;
  matchedTx: Transaction | null;
  effectivePaid: boolean;
  effectivePaidDate: string | null;
  autoSynced: boolean;
}

export function normalizeBillTitle(s: string | null | undefined): string {
  return String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function getDueDateISO(month: string, dueDay: number | null): string | null {
  if (!month || !dueDay) return null;
  const [y, m] = month.split("-").map(Number);
  const maxDay = new Date(y, m, 0).getDate();
  const clamped = Math.min(Math.max(1, dueDay), maxDay);
  return `${month}-${String(clamped).padStart(2, "0")}`;
}

export function resolveBillDueDate(bill: MonthlyBill): string | null {
  if (bill.due_date && /^\d{4}-\d{2}-\d{2}$/.test(bill.due_date)) return bill.due_date;
  return getDueDateISO(bill.month, bill.due_day);
}

/**
 * One-way read-only sync: matches monthly bills in `month` against expense transactions
 * in the same month whose normalized title AND rounded amount match (1-to-1).
 */
export function getMonthBillsWithSync(
  bills: MonthlyBill[],
  transactions: Transaction[],
  month: string
): EnrichedMonthlyBill[] {
  const monthBills = bills.filter((b) => b.month === month);
  const monthExpenses = transactions.filter(
    (tx) => tx.type === "expense" && tx.transaction_date.slice(0, 7) === month
  );

  const usedTxIds = new Set<string>();
  const matchedByBillId = new Map<string, Transaction>();

  const ordered = [...monthBills].sort((a, b) =>
    (resolveBillDueDate(a) || "9999-99-99").localeCompare(resolveBillDueDate(b) || "9999-99-99")
  );

  for (const b of ordered) {
    const bTitle = normalizeBillTitle(b.title);
    const bAmt = roundMoney(b.amount);
    if (!bTitle || bAmt <= 0) continue;
    const hit = monthExpenses.find(
      (tx) =>
        !usedTxIds.has(tx.id) &&
        normalizeBillTitle(tx.title) === bTitle &&
        Math.abs(roundMoney(tx.amount) - bAmt) < 0.005
    );
    if (hit) {
      usedTxIds.add(hit.id);
      matchedByBillId.set(b.id, hit);
    }
  }

  const enriched: EnrichedMonthlyBill[] = monthBills.map((b) => {
    const matchedTx = matchedByBillId.get(b.id) ?? null;
    const effectivePaid = Boolean(b.is_paid || matchedTx);
    const effectivePaidDate = matchedTx?.transaction_date || b.paid_date || null;
    return {
      bill: b,
      matchedTx,
      effectivePaid,
      effectivePaidDate,
      autoSynced: Boolean(matchedTx),
    };
  });

  enriched.sort((a, b) => {
    if (a.effectivePaid !== b.effectivePaid) return a.effectivePaid ? 1 : -1;
    const da = resolveBillDueDate(a.bill) || "9999-99-99";
    const db = resolveBillDueDate(b.bill) || "9999-99-99";
    if (da !== db) return da.localeCompare(db);
    return a.bill.title.localeCompare(b.bill.title, "th");
  });

  return enriched;
}
