import { roundMoney } from "@/lib/format";
import type { Category, Debt, Transaction } from "@/types/finance";

export interface SyncedDebtTxEntry {
  id: string;
  source: "transaction";
  tx_id: string;
  debt_id: string;
  account_id: string;
  amount: number;
  payment_date: string;
  title: string;
  person_name: string;
  note: string;
  created_at: string;
}

export interface DebtSyncBucket {
  txPaid: number;
  matchedTxs: SyncedDebtTxEntry[];
}

export function normDebtLabel(s: string | null | undefined): string {
  return String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function isDebtCategory(cat: Category | null | undefined): boolean {
  const n = normDebtLabel(cat?.name);
  return n === "หนี้สิน" || n.includes("หนี้");
}

export function getDebtExpenseTitles(
  transactions: Transaction[],
  categoryMap: Map<string, Category>
): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    const cat = tx.category_id ? categoryMap.get(tx.category_id) : null;
    if (!isDebtCategory(cat)) continue;
    const t = tx.title.trim();
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      list.push(t);
    }
  }
  return list;
}

export function computeDebtExpenseSync(
  debts: Debt[],
  transactions: Transaction[],
  categoryMap: Map<string, Category>
): {
  byDebtId: Map<string, DebtSyncBucket>;
  matchedAll: SyncedDebtTxEntry[];
} {
  const byDebtId = new Map<string, DebtSyncBucket>();
  debts.forEach((d) => byDebtId.set(d.id, { txPaid: 0, matchedTxs: [] }));
  const matchedAll: SyncedDebtTxEntry[] = [];

  const normalizedDebts = debts
    .map((debt) => ({ debt, key: normDebtLabel(debt.name) }))
    .filter((x) => x.key.length > 0);

  if (normalizedDebts.length === 0) return { byDebtId, matchedAll };

  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    const cat = tx.category_id ? categoryMap.get(tx.category_id) : null;
    if (!isDebtCategory(cat)) continue;
    const txKey = normDebtLabel(tx.title);
    if (!txKey) continue;

    let hit = normalizedDebts.find((x) => x.key === txKey);
    if (!hit) {
      const candidates = normalizedDebts
        .filter((x) => txKey.includes(x.key) || x.key.includes(txKey))
        .sort((a, b) => b.key.length - a.key.length);
      hit = candidates[0];
    }
    if (!hit) continue;

    const bucket = byDebtId.get(hit.debt.id)!;
    const amt = roundMoney(Number(tx.amount || 0));
    bucket.txPaid = roundMoney(bucket.txPaid + amt);
    const entry: SyncedDebtTxEntry = {
      id: `txsync-${tx.id}`,
      source: "transaction",
      tx_id: tx.id,
      debt_id: hit.debt.id,
      account_id: tx.account_id,
      amount: amt,
      payment_date: tx.transaction_date,
      title: tx.title,
      person_name: tx.person_name || "",
      note: tx.note || "",
      created_at: tx.created_at || "",
    };
    bucket.matchedTxs.push(entry);
    matchedAll.push(entry);
  }

  return { byDebtId, matchedAll };
}
