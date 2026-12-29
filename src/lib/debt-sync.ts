import { roundMoney } from "@/lib/format";
import type { Category, Debt, TitlePreset, Transaction } from "@/types/finance";

export interface DebtTitleCandidate {
  title: string;
  person_name: string;
  isDebtCat: boolean;
}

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

export function getDebtTitleCandidates(
  transactions: Transaction[],
  titlePresets: TitlePreset[],
  categoryMap: Map<string, Category>
): {
  debtTitles: DebtTitleCandidate[];
  otherTitles: DebtTitleCandidate[];
  allTitles: DebtTitleCandidate[];
} {
  const seen = new Set<string>();
  const debtTitles: DebtTitleCandidate[] = [];
  const otherTitles: DebtTitleCandidate[] = [];

  const add = (title: string | undefined, person_name: string | undefined, isDebtCat: boolean) => {
    const clean = String(title ?? "").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const item: DebtTitleCandidate = {
      title: clean,
      person_name: String(person_name ?? "").trim(),
      isDebtCat,
    };
    if (isDebtCat) debtTitles.push(item);
    else otherTitles.push(item);
  };

  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    const cat = tx.category_id ? categoryMap.get(tx.category_id) : null;
    if (isDebtCategory(cat)) add(tx.title, tx.person_name, true);
  }
  for (const p of titlePresets) {
    if (p.type !== "expense") continue;
    const cat = p.category_id ? categoryMap.get(p.category_id) : null;
    if (isDebtCategory(cat)) add(p.title, p.person_name, true);
  }
  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    add(tx.title, tx.person_name, false);
  }
  for (const p of titlePresets) {
    if (p.type !== "expense") continue;
    add(p.title, p.person_name, false);
  }

  return { debtTitles, otherTitles, allTitles: [...debtTitles, ...otherTitles] };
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
