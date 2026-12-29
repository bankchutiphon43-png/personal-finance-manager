import crypto from "node:crypto";
import { getSqliteDb, runInSqliteTransaction } from "@/lib/db/sqlite";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { roundMoney, shiftMonth } from "@/lib/format";
import type {
  Account,
  AccountType,
  BackupPayload,
  BillPreset,
  Budget,
  Category,
  CategoryType,
  Debt,
  DebtPayment,
  DebtType,
  MonthlyBill,
  SavingsGoal,
  SavingsTransaction,
  SavingsTxType,
  TitlePreset,
  Transaction,
  TransactionType,
} from "@/types/finance";

function mapSqliteAccount(row: Record<string, unknown>): Account {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name),
    type: row.type as AccountType,
    balance: roundMoney(Number(row.balance)),
    initial_balance: roundMoney(Number(row.initial_balance)),
    color: String(row.color),
    icon: String(row.icon),
    is_archived: Boolean(row.is_archived),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapSqliteCategory(row: Record<string, unknown>): Category {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name),
    type: row.type as CategoryType,
    icon: String(row.icon),
    color: String(row.color),
    is_default: Boolean(row.is_default),
    created_at: String(row.created_at),
  };
}

function mapSqliteTransaction(row: Record<string, unknown>): Transaction {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    type: row.type as TransactionType,
    title: String(row.title),
    amount: roundMoney(Number(row.amount)),
    transaction_date: String(row.transaction_date),
    category_id: row.category_id ? String(row.category_id) : null,
    account_id: String(row.account_id),
    to_account_id: row.to_account_id ? String(row.to_account_id) : null,
    person_name: String(row.person_name ?? ""),
    note: String(row.note ?? ""),
    receipt_url: row.receipt_url ? String(row.receipt_url) : null,
    idempotency_key: row.idempotency_key ? String(row.idempotency_key) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapSqliteBudget(row: Record<string, unknown>): Budget {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    category_id: row.category_id ? String(row.category_id) : null,
    month: String(row.month),
    amount: roundMoney(Number(row.amount)),
    alert_threshold: Number(row.alert_threshold ?? 80),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapSqliteGoal(row: Record<string, unknown>): SavingsGoal {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name),
    target_amount: roundMoney(Number(row.target_amount)),
    current_amount: roundMoney(Number(row.current_amount)),
    target_date: row.target_date ? String(row.target_date) : null,
    linked_account_id: row.linked_account_id ? String(row.linked_account_id) : null,
    icon: String(row.icon),
    color: String(row.color),
    status: row.status as SavingsGoal["status"],
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapSqliteSavingsTx(row: Record<string, unknown>): SavingsTransaction {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    goal_id: String(row.goal_id),
    account_id: row.account_id ? String(row.account_id) : null,
    amount: roundMoney(Number(row.amount)),
    type: row.type as SavingsTxType,
    transaction_date: String(row.transaction_date),
    note: String(row.note ?? ""),
    created_at: String(row.created_at),
  };
}

// ============================================================================
// ACCOUNTS
// ============================================================================

export async function listAccounts(userId: string): Promise<Account[]> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("accounts")
      .select("*")
      .eq("user_id", userId)
      .eq("is_archived", false)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((a) => ({
      ...a,
      balance: roundMoney(Number(a.balance)),
      initial_balance: roundMoney(Number(a.initial_balance)),
    })) as Account[];
  }
  const db = getSqliteDb();
  const rows = db
    .prepare("SELECT * FROM accounts WHERE user_id = ? AND is_archived = 0 ORDER BY created_at ASC")
    .all(userId) as Record<string, unknown>[];
  return rows.map(mapSqliteAccount);
}

export async function createAccount(
  userId: string,
  input: { name: string; type: AccountType; balance: number; color: string; icon: string }
): Promise<Account> {
  const bal = roundMoney(input.balance);
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("accounts")
      .insert({
        user_id: userId,
        name: input.name.trim(),
        type: input.type,
        balance: bal,
        initial_balance: bal,
        color: input.color,
        icon: input.icon,
      })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "สร้างบัญชีไม่สำเร็จ");
    return { ...data, balance: roundMoney(Number(data.balance)) } as Account;
  }
  const db = getSqliteDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO accounts (id, user_id, name, type, balance, initial_balance, color, icon, is_archived, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(id, userId, input.name.trim(), input.type, bal, bal, input.color, input.icon, now, now);
  const row = db.prepare("SELECT * FROM accounts WHERE id = ?").get(id) as Record<string, unknown>;
  return mapSqliteAccount(row);
}

export async function updateAccount(
  userId: string,
  id: string,
  input: { name: string; type: AccountType; balance: number; color: string; icon: string }
): Promise<Account> {
  const bal = roundMoney(input.balance);
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("accounts")
      .update({
        name: input.name.trim(),
        type: input.type,
        balance: bal,
        color: input.color,
        icon: input.icon,
      })
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "แก้ไขบัญชีไม่สำเร็จ");
    return { ...data, balance: roundMoney(Number(data.balance)) } as Account;
  }
  const db = getSqliteDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `UPDATE accounts SET name = ?, type = ?, balance = ?, color = ?, icon = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    )
    .run(input.name.trim(), input.type, bal, input.color, input.icon, now, id, userId);
  if (res.changes === 0) throw new Error("ไม่พบบัญชีที่ต้องการแก้ไข");
  const row = db.prepare("SELECT * FROM accounts WHERE id = ?").get(id) as Record<string, unknown>;
  return mapSqliteAccount(row);
}

export async function deleteAccount(userId: string, id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb.from("accounts").delete().eq("id", id).eq("user_id", userId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = getSqliteDb();
  const res = db.prepare("DELETE FROM accounts WHERE id = ? AND user_id = ?").run(id, userId);
  if (res.changes === 0) throw new Error("ไม่พบบัญชีที่ต้องการลบ");
}

// ============================================================================
// CATEGORIES
// ============================================================================

export async function listCategories(userId: string): Promise<Category[]> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("categories")
      .select("*")
      .eq("user_id", userId)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as Category[];
  }
  const db = getSqliteDb();
  const rows = db
    .prepare("SELECT * FROM categories WHERE user_id = ? ORDER BY is_default DESC, created_at ASC")
    .all(userId) as Record<string, unknown>[];
  return rows.map(mapSqliteCategory);
}

export async function createCategory(
  userId: string,
  input: { name: string; type: CategoryType; icon: string; color: string }
): Promise<Category> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("categories")
      .insert({
        user_id: userId,
        name: input.name.trim(),
        type: input.type,
        icon: input.icon,
        color: input.color,
        is_default: false,
      })
      .select("*")
      .single();
    if (error) {
      if (error.code === "23505") throw new Error("มีหมวดหมู่ชื่อนี้อยู่แล้ว");
      throw new Error(error.message);
    }
    return data as Category;
  }
  const db = getSqliteDb();
  const existing = db
    .prepare("SELECT id FROM categories WHERE user_id = ? AND type = ? AND name = ?")
    .get(userId, input.type, input.name.trim());
  if (existing) throw new Error("มีหมวดหมู่ชื่อนี้อยู่แล้ว");
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO categories (id, user_id, name, type, icon, color, is_default, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, userId, input.name.trim(), input.type, input.icon, input.color, now);
  const row = db.prepare("SELECT * FROM categories WHERE id = ?").get(id) as Record<string, unknown>;
  return mapSqliteCategory(row);
}

export async function updateCategory(
  userId: string,
  id: string,
  input: { name: string; type: CategoryType; icon: string; color: string }
): Promise<Category> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("categories")
      .update({
        name: input.name.trim(),
        type: input.type,
        icon: input.icon,
        color: input.color,
      })
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error || !data) {
      if (error?.code === "23505") throw new Error("มีหมวดหมู่ชื่อนี้อยู่แล้ว");
      throw new Error(error?.message || "แก้ไขหมวดหมู่ไม่สำเร็จ");
    }
    return data as Category;
  }
  const db = getSqliteDb();
  const conflict = db
    .prepare("SELECT id FROM categories WHERE user_id = ? AND type = ? AND name = ? AND id <> ?")
    .get(userId, input.type, input.name.trim(), id);
  if (conflict) throw new Error("มีหมวดหมู่ชื่อนี้อยู่แล้ว");
  const res = db
    .prepare(
      "UPDATE categories SET name = ?, type = ?, icon = ?, color = ? WHERE id = ? AND user_id = ?"
    )
    .run(input.name.trim(), input.type, input.icon, input.color, id, userId);
  if (res.changes === 0) throw new Error("ไม่พบหมวดหมู่ที่ต้องการแก้ไข");
  const row = db.prepare("SELECT * FROM categories WHERE id = ?").get(id) as Record<string, unknown>;
  return mapSqliteCategory(row);
}

export async function deleteCategory(userId: string, id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb.from("categories").delete().eq("id", id).eq("user_id", userId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = getSqliteDb();
  const res = db.prepare("DELETE FROM categories WHERE id = ? AND user_id = ?").run(id, userId);
  if (res.changes === 0) throw new Error("ไม่พบหมวดหมู่ที่ต้องการลบ");
}

// ============================================================================
// TRANSACTIONS (with atomic automatic account balance sync & duplicate guard)
// ============================================================================

export async function listTransactions(
  userId: string,
  filters?: {
    search?: string;
    type?: TransactionType | "all";
    category_id?: string;
    account_id?: string;
    person_name?: string;
    start_date?: string;
    end_date?: string;
    limit?: number;
  }
): Promise<Transaction[]> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    let query = sb
      .from("transactions")
      .select("*")
      .eq("user_id", userId)
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false });

    if (filters?.type && filters.type !== "all") query = query.eq("type", filters.type);
    if (filters?.category_id) query = query.eq("category_id", filters.category_id);
    if (filters?.account_id) {
      query = query.or(
        `account_id.eq.${filters.account_id},to_account_id.eq.${filters.account_id}`
      );
    }
    if (filters?.person_name) query = query.eq("person_name", filters.person_name);
    if (filters?.start_date) query = query.gte("transaction_date", filters.start_date);
    if (filters?.end_date) query = query.lte("transaction_date", filters.end_date);
    if (filters?.limit) query = query.limit(filters.limit);

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    let items = (data ?? []).map((t) => ({
      ...t,
      person_name: String(t.person_name ?? ""),
      amount: roundMoney(Number(t.amount)),
    })) as Transaction[];

    if (filters?.search) {
      const q = filters.search.trim().toLowerCase();
      items = items.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.note.toLowerCase().includes(q) ||
          t.person_name.toLowerCase().includes(q)
      );
    }
    return items;
  }

  const db = getSqliteDb();
  const clauses = ["user_id = ?"];
  const params: Array<string | number> = [userId];

  if (filters?.type && filters.type !== "all") {
    clauses.push("type = ?");
    params.push(filters.type);
  }
  if (filters?.category_id) {
    clauses.push("category_id = ?");
    params.push(filters.category_id);
  }
  if (filters?.account_id) {
    clauses.push("(account_id = ? OR to_account_id = ?)");
    params.push(filters.account_id, filters.account_id);
  }
  if (filters?.person_name) {
    clauses.push("person_name = ?");
    params.push(filters.person_name);
  }
  if (filters?.start_date) {
    clauses.push("transaction_date >= ?");
    params.push(filters.start_date);
  }
  if (filters?.end_date) {
    clauses.push("transaction_date <= ?");
    params.push(filters.end_date);
  }
  if (filters?.search) {
    clauses.push("(LOWER(title) LIKE ? OR LOWER(note) LIKE ? OR LOWER(person_name) LIKE ?)");
    const like = `%${filters.search.trim().toLowerCase()}%`;
    params.push(like, like, like);
  }

  const limitSql = filters?.limit ? ` LIMIT ${Number(filters.limit)}` : "";
  const rows = db
    .prepare(
      `SELECT * FROM transactions WHERE ${clauses.join(" AND ")}
       ORDER BY transaction_date DESC, created_at DESC${limitSql}`
    )
    .all(...params) as Record<string, unknown>[];
  return rows.map(mapSqliteTransaction);
}

function applySqliteBalanceDelta(
  db: ReturnType<typeof getSqliteDb>,
  tx: { type: TransactionType; amount: number; account_id: string; to_account_id: string | null },
  direction: 1 | -1
) {
  const amt = roundMoney(tx.amount) * direction;
  const now = new Date().toISOString();
  if (tx.type === "income") {
    db.prepare("UPDATE accounts SET balance = ROUND(balance + ?, 2), updated_at = ? WHERE id = ?").run(
      amt,
      now,
      tx.account_id
    );
  } else if (tx.type === "expense") {
    db.prepare("UPDATE accounts SET balance = ROUND(balance - ?, 2), updated_at = ? WHERE id = ?").run(
      amt,
      now,
      tx.account_id
    );
  } else if (tx.type === "transfer") {
    db.prepare("UPDATE accounts SET balance = ROUND(balance - ?, 2), updated_at = ? WHERE id = ?").run(
      amt,
      now,
      tx.account_id
    );
    if (tx.to_account_id) {
      db.prepare("UPDATE accounts SET balance = ROUND(balance + ?, 2), updated_at = ? WHERE id = ?").run(
        amt,
        now,
        tx.to_account_id
      );
    }
  }
}

export async function createTransaction(
  userId: string,
  input: {
    type: TransactionType;
    title: string;
    amount: number;
    transaction_date: string;
    category_id?: string | null;
    account_id: string;
    to_account_id?: string | null;
    person_name?: string;
    note?: string;
    receipt_url?: string | null;
    idempotency_key?: string | null;
  }
): Promise<{ transaction: Transaction; deduplicated: boolean }> {
  const amt = roundMoney(input.amount);
  const categoryId = input.type === "transfer" ? null : input.category_id || null;
  const toAccountId = input.type === "transfer" ? input.to_account_id || null : null;
  const personName = (input.person_name ?? "").trim();

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();

    if (input.idempotency_key) {
      const { data: existing } = await sb
        .from("transactions")
        .select("*")
        .eq("user_id", userId)
        .eq("idempotency_key", input.idempotency_key)
        .maybeSingle();
      if (existing) {
        return {
          transaction: {
            ...existing,
            person_name: String(existing.person_name ?? ""),
            amount: roundMoney(Number(existing.amount)),
          } as Transaction,
          deduplicated: true,
        };
      }
    }

    const { data, error } = await sb
      .from("transactions")
      .insert({
        user_id: userId,
        type: input.type,
        title: input.title.trim(),
        amount: amt,
        transaction_date: input.transaction_date,
        category_id: categoryId,
        account_id: input.account_id,
        to_account_id: toAccountId,
        person_name: personName,
        note: (input.note ?? "").trim(),
        receipt_url: input.receipt_url ?? null,
        idempotency_key: input.idempotency_key ?? null,
      })
      .select("*")
      .single();

    if (error || !data) throw new Error(error?.message || "บันทึกรายการไม่สำเร็จ");
    return {
      transaction: {
        ...data,
        person_name: String(data.person_name ?? ""),
        amount: roundMoney(Number(data.amount)),
      } as Transaction,
      deduplicated: false,
    };
  }

  return runInSqliteTransaction((db) => {
    // 1. Idempotency check (prevents double-click duplicate entries)
    if (input.idempotency_key) {
      const existing = db
        .prepare("SELECT * FROM transactions WHERE user_id = ? AND idempotency_key = ?")
        .get(userId, input.idempotency_key) as Record<string, unknown> | undefined;
      if (existing) {
        return { transaction: mapSqliteTransaction(existing), deduplicated: true };
      }
    }

    // 2. Ownership verification (RLS equivalent)
    const srcAcc = db
      .prepare("SELECT id FROM accounts WHERE id = ? AND user_id = ?")
      .get(input.account_id, userId);
    if (!srcAcc) throw new Error("ไม่พบบัญชีที่เลือก");

    if (toAccountId) {
      const dstAcc = db
        .prepare("SELECT id FROM accounts WHERE id = ? AND user_id = ?")
        .get(toAccountId, userId);
      if (!dstAcc) throw new Error("ไม่พบบัญชีปลายทางที่เลือก");
    }

    if (categoryId) {
      const cat = db
        .prepare("SELECT id FROM categories WHERE id = ? AND user_id = ?")
        .get(categoryId, userId);
      if (!cat) throw new Error("ไม่พบหมวดหมู่ที่เลือก");
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO transactions
       (id, user_id, type, title, amount, transaction_date, category_id, account_id, to_account_id, person_name, note, receipt_url, idempotency_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      userId,
      input.type,
      input.title.trim(),
      amt,
      input.transaction_date,
      categoryId,
      input.account_id,
      toAccountId,
      personName,
      (input.note ?? "").trim(),
      input.receipt_url ?? null,
      input.idempotency_key ?? null,
      now,
      now
    );

    applySqliteBalanceDelta(
      db,
      { type: input.type, amount: amt, account_id: input.account_id, to_account_id: toAccountId },
      1
    );

    const created = db
      .prepare("SELECT * FROM transactions WHERE id = ?")
      .get(id) as Record<string, unknown>;
    return { transaction: mapSqliteTransaction(created), deduplicated: false };
  });
}

export async function updateTransaction(
  userId: string,
  id: string,
  input: {
    type: TransactionType;
    title: string;
    amount: number;
    transaction_date: string;
    category_id?: string | null;
    account_id: string;
    to_account_id?: string | null;
    person_name?: string;
    note?: string;
    receipt_url?: string | null;
  }
): Promise<Transaction> {
  const amt = roundMoney(input.amount);
  const categoryId = input.type === "transfer" ? null : input.category_id || null;
  const toAccountId = input.type === "transfer" ? input.to_account_id || null : null;
  const personName = (input.person_name ?? "").trim();

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("transactions")
      .update({
        type: input.type,
        title: input.title.trim(),
        amount: amt,
        transaction_date: input.transaction_date,
        category_id: categoryId,
        account_id: input.account_id,
        to_account_id: toAccountId,
        person_name: personName,
        note: (input.note ?? "").trim(),
        receipt_url: input.receipt_url ?? null,
      })
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "แก้ไขรายการไม่สำเร็จ");
    return {
      ...data,
      person_name: String(data.person_name ?? ""),
      amount: roundMoney(Number(data.amount)),
    } as Transaction;
  }

  return runInSqliteTransaction((db) => {
    const oldRow = db
      .prepare("SELECT * FROM transactions WHERE id = ? AND user_id = ?")
      .get(id, userId) as Record<string, unknown> | undefined;
    if (!oldRow) throw new Error("ไม่พบรายการธุรกรรมที่ต้องการแก้ไข");
    const oldTx = mapSqliteTransaction(oldRow);

    const srcAcc = db
      .prepare("SELECT id FROM accounts WHERE id = ? AND user_id = ?")
      .get(input.account_id, userId);
    if (!srcAcc) throw new Error("ไม่พบบัญชีที่เลือก");

    if (toAccountId) {
      const dstAcc = db
        .prepare("SELECT id FROM accounts WHERE id = ? AND user_id = ?")
        .get(toAccountId, userId);
      if (!dstAcc) throw new Error("ไม่พบบัญชีปลายทางที่เลือก");
    }

    // Reverse old balance effect, apply new balance effect
    applySqliteBalanceDelta(db, oldTx, -1);

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE transactions
       SET type = ?, title = ?, amount = ?, transaction_date = ?, category_id = ?, account_id = ?, to_account_id = ?, person_name = ?, note = ?, receipt_url = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      input.type,
      input.title.trim(),
      amt,
      input.transaction_date,
      categoryId,
      input.account_id,
      toAccountId,
      personName,
      (input.note ?? "").trim(),
      input.receipt_url ?? null,
      now,
      id,
      userId
    );

    applySqliteBalanceDelta(
      db,
      { type: input.type, amount: amt, account_id: input.account_id, to_account_id: toAccountId },
      1
    );

    const updated = db
      .prepare("SELECT * FROM transactions WHERE id = ?")
      .get(id) as Record<string, unknown>;
    return mapSqliteTransaction(updated);
  });
}

export async function deleteTransaction(userId: string, id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb.from("transactions").delete().eq("id", id).eq("user_id", userId);
    if (error) throw new Error(error.message);
    return;
  }

  runInSqliteTransaction((db) => {
    const oldRow = db
      .prepare("SELECT * FROM transactions WHERE id = ? AND user_id = ?")
      .get(id, userId) as Record<string, unknown> | undefined;
    if (!oldRow) throw new Error("ไม่พบรายการธุรกรรมที่ต้องการลบ");
    const oldTx = mapSqliteTransaction(oldRow);
    applySqliteBalanceDelta(db, oldTx, -1);
    db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?").run(id, userId);
  });
}

// ============================================================================
// BUDGETS
// ============================================================================

export async function listBudgets(userId: string, month?: string): Promise<Budget[]> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    let query = sb.from("budgets").select("*").eq("user_id", userId).order("created_at", { ascending: true });
    if (month) query = query.eq("month", month);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []).map((b) => ({ ...b, amount: roundMoney(Number(b.amount)) })) as Budget[];
  }
  const db = getSqliteDb();
  const rows = month
    ? (db
        .prepare("SELECT * FROM budgets WHERE user_id = ? AND month = ? ORDER BY created_at ASC")
        .all(userId, month) as Record<string, unknown>[])
    : (db
        .prepare("SELECT * FROM budgets WHERE user_id = ? ORDER BY month DESC, created_at ASC")
        .all(userId) as Record<string, unknown>[]);
  return rows.map(mapSqliteBudget);
}

export async function upsertBudget(
  userId: string,
  input: { category_id?: string | null; month: string; amount: number; alert_threshold: number }
): Promise<Budget> {
  const catId = input.category_id || null;
  const amt = roundMoney(input.amount);

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    let findQuery = sb.from("budgets").select("id").eq("user_id", userId).eq("month", input.month);
    findQuery = catId ? findQuery.eq("category_id", catId) : findQuery.is("category_id", null);
    const { data: existing } = await findQuery.maybeSingle();

    if (existing) {
      const { data, error } = await sb
        .from("budgets")
        .update({ amount: amt, alert_threshold: input.alert_threshold })
        .eq("id", existing.id)
        .eq("user_id", userId)
        .select("*")
        .single();
      if (error || !data) throw new Error(error?.message || "อัปเดตงบประมาณไม่สำเร็จ");
      return { ...data, amount: roundMoney(Number(data.amount)) } as Budget;
    }

    const { data, error } = await sb
      .from("budgets")
      .insert({
        user_id: userId,
        category_id: catId,
        month: input.month,
        amount: amt,
        alert_threshold: input.alert_threshold,
      })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "สร้างงบประมาณไม่สำเร็จ");
    return { ...data, amount: roundMoney(Number(data.amount)) } as Budget;
  }

  const db = getSqliteDb();
  const now = new Date().toISOString();
  const existing = (catId
    ? db
        .prepare("SELECT id FROM budgets WHERE user_id = ? AND month = ? AND category_id = ?")
        .get(userId, input.month, catId)
    : db
        .prepare("SELECT id FROM budgets WHERE user_id = ? AND month = ? AND category_id IS NULL")
        .get(userId, input.month)) as { id: string } | undefined;

  if (existing) {
    db.prepare(
      "UPDATE budgets SET amount = ?, alert_threshold = ?, updated_at = ? WHERE id = ? AND user_id = ?"
    ).run(amt, input.alert_threshold, now, existing.id, userId);
    const row = db.prepare("SELECT * FROM budgets WHERE id = ?").get(existing.id) as Record<string, unknown>;
    return mapSqliteBudget(row);
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO budgets (id, user_id, category_id, month, amount, alert_threshold, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId, catId, input.month, amt, input.alert_threshold, now, now);
  const row = db.prepare("SELECT * FROM budgets WHERE id = ?").get(id) as Record<string, unknown>;
  return mapSqliteBudget(row);
}

export async function deleteBudget(userId: string, id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb.from("budgets").delete().eq("id", id).eq("user_id", userId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = getSqliteDb();
  const res = db.prepare("DELETE FROM budgets WHERE id = ? AND user_id = ?").run(id, userId);
  if (res.changes === 0) throw new Error("ไม่พบงบประมาณที่ต้องการลบ");
}

// ============================================================================
// SAVINGS GOALS & SAVINGS TRANSACTIONS
// ============================================================================

export async function listSavingsGoals(userId: string): Promise<SavingsGoal[]> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("savings_goals")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((g) => ({
      ...g,
      target_amount: roundMoney(Number(g.target_amount)),
      current_amount: roundMoney(Number(g.current_amount)),
    })) as SavingsGoal[];
  }
  const db = getSqliteDb();
  const rows = db
    .prepare("SELECT * FROM savings_goals WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as Record<string, unknown>[];
  return rows.map(mapSqliteGoal);
}

export async function createSavingsGoal(
  userId: string,
  input: {
    name: string;
    target_amount: number;
    target_date?: string | null;
    linked_account_id?: string | null;
    icon: string;
    color: string;
  }
): Promise<SavingsGoal> {
  const target = roundMoney(input.target_amount);
  const targetDate = input.target_date || null;
  const linkedAccountId = input.linked_account_id || null;

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("savings_goals")
      .insert({
        user_id: userId,
        name: input.name.trim(),
        target_amount: target,
        current_amount: 0,
        target_date: targetDate,
        linked_account_id: linkedAccountId,
        icon: input.icon,
        color: input.color,
        status: "active",
      })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "สร้างเป้าหมายการออมไม่สำเร็จ");
    return {
      ...data,
      target_amount: roundMoney(Number(data.target_amount)),
      current_amount: roundMoney(Number(data.current_amount)),
    } as SavingsGoal;
  }

  const db = getSqliteDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO savings_goals
     (id, user_id, name, target_amount, current_amount, target_date, linked_account_id, icon, color, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, 'active', ?, ?)`
  ).run(id, userId, input.name.trim(), target, targetDate, linkedAccountId, input.icon, input.color, now, now);
  const row = db.prepare("SELECT * FROM savings_goals WHERE id = ?").get(id) as Record<string, unknown>;
  return mapSqliteGoal(row);
}

export async function updateSavingsGoal(
  userId: string,
  id: string,
  input: {
    name: string;
    target_amount: number;
    target_date?: string | null;
    linked_account_id?: string | null;
    icon: string;
    color: string;
  }
): Promise<SavingsGoal> {
  const target = roundMoney(input.target_amount);
  const targetDate = input.target_date || null;
  const linkedAccountId = input.linked_account_id || null;

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("savings_goals")
      .update({
        name: input.name.trim(),
        target_amount: target,
        target_date: targetDate,
        linked_account_id: linkedAccountId,
        icon: input.icon,
        color: input.color,
      })
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "แก้ไขเป้าหมายการออมไม่สำเร็จ");
    return {
      ...data,
      target_amount: roundMoney(Number(data.target_amount)),
      current_amount: roundMoney(Number(data.current_amount)),
    } as SavingsGoal;
  }

  const db = getSqliteDb();
  const existing = db
    .prepare("SELECT current_amount FROM savings_goals WHERE id = ? AND user_id = ?")
    .get(id, userId) as { current_amount: number } | undefined;
  if (!existing) throw new Error("ไม่พบเป้าหมายการออม");
  const status = existing.current_amount >= target ? "completed" : "active";
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE savings_goals
     SET name = ?, target_amount = ?, target_date = ?, linked_account_id = ?, icon = ?, color = ?, status = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(input.name.trim(), target, targetDate, linkedAccountId, input.icon, input.color, status, now, id, userId);
  const row = db.prepare("SELECT * FROM savings_goals WHERE id = ?").get(id) as Record<string, unknown>;
  return mapSqliteGoal(row);
}

export async function deleteSavingsGoal(userId: string, id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb.from("savings_goals").delete().eq("id", id).eq("user_id", userId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = getSqliteDb();
  const res = db.prepare("DELETE FROM savings_goals WHERE id = ? AND user_id = ?").run(id, userId);
  if (res.changes === 0) throw new Error("ไม่พบเป้าหมายการออม");
}

export async function listSavingsTransactions(userId: string): Promise<SavingsTransaction[]> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("savings_transactions")
      .select("*")
      .eq("user_id", userId)
      .order("transaction_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((t) => ({
      ...t,
      amount: roundMoney(Number(t.amount)),
    })) as SavingsTransaction[];
  }
  const db = getSqliteDb();
  const rows = db
    .prepare(
      "SELECT * FROM savings_transactions WHERE user_id = ? ORDER BY transaction_date DESC, created_at DESC"
    )
    .all(userId) as Record<string, unknown>[];
  return rows.map(mapSqliteSavingsTx);
}

export async function createSavingsTransaction(
  userId: string,
  input: {
    goal_id: string;
    account_id?: string | null;
    amount: number;
    type: SavingsTxType;
    transaction_date: string;
    note?: string;
  }
): Promise<SavingsTransaction> {
  const amt = roundMoney(input.amount);
  const accountId = input.account_id || null;

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("savings_transactions")
      .insert({
        user_id: userId,
        goal_id: input.goal_id,
        account_id: accountId,
        amount: amt,
        type: input.type,
        transaction_date: input.transaction_date,
        note: (input.note ?? "").trim(),
      })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "บันทึกเงินออมไม่สำเร็จ");
    return { ...data, amount: roundMoney(Number(data.amount)) } as SavingsTransaction;
  }

  return runInSqliteTransaction((db) => {
    const goal = db
      .prepare("SELECT * FROM savings_goals WHERE id = ? AND user_id = ?")
      .get(input.goal_id, userId) as Record<string, unknown> | undefined;
    if (!goal) throw new Error("ไม่พบเป้าหมายการออม");

    if (accountId) {
      const acc = db
        .prepare("SELECT id FROM accounts WHERE id = ? AND user_id = ?")
        .get(accountId, userId);
      if (!acc) throw new Error("ไม่พบบัญชีที่เลือก");
    }

    const delta = input.type === "deposit" ? amt : -amt;
    const nextCurrent = Math.max(0, roundMoney(Number(goal.current_amount) + delta));
    const nextStatus = nextCurrent >= Number(goal.target_amount) ? "completed" : "active";

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO savings_transactions (id, user_id, goal_id, account_id, amount, type, transaction_date, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, userId, input.goal_id, accountId, amt, input.type, input.transaction_date, (input.note ?? "").trim(), now);

    db.prepare(
      "UPDATE savings_goals SET current_amount = ?, status = ?, updated_at = ? WHERE id = ? AND user_id = ?"
    ).run(nextCurrent, nextStatus, now, input.goal_id, userId);

    if (accountId) {
      db.prepare("UPDATE accounts SET balance = ROUND(balance - ?, 2), updated_at = ? WHERE id = ?").run(
        delta,
        now,
        accountId
      );
    }

    const row = db
      .prepare("SELECT * FROM savings_transactions WHERE id = ?")
      .get(id) as Record<string, unknown>;
    return mapSqliteSavingsTx(row);
  });
}

export async function deleteSavingsTransaction(userId: string, id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb
      .from("savings_transactions")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return;
  }

  runInSqliteTransaction((db) => {
    const row = db
      .prepare("SELECT * FROM savings_transactions WHERE id = ? AND user_id = ?")
      .get(id, userId) as Record<string, unknown> | undefined;
    if (!row) throw new Error("ไม่พบรายการออมที่ต้องการลบ");
    const tx = mapSqliteSavingsTx(row);
    const goal = db
      .prepare("SELECT * FROM savings_goals WHERE id = ? AND user_id = ?")
      .get(tx.goal_id, userId) as Record<string, unknown> | undefined;

    const reverseDelta = tx.type === "deposit" ? -tx.amount : tx.amount;
    const now = new Date().toISOString();

    if (goal) {
      const nextCurrent = Math.max(0, roundMoney(Number(goal.current_amount) + reverseDelta));
      const nextStatus = nextCurrent >= Number(goal.target_amount) ? "completed" : "active";
      db.prepare(
        "UPDATE savings_goals SET current_amount = ?, status = ?, updated_at = ? WHERE id = ?"
      ).run(nextCurrent, nextStatus, now, tx.goal_id);
    }

    if (tx.account_id) {
      db.prepare("UPDATE accounts SET balance = ROUND(balance - ?, 2), updated_at = ? WHERE id = ?").run(
        reverseDelta,
        now,
        tx.account_id
      );
    }

    db.prepare("DELETE FROM savings_transactions WHERE id = ? AND user_id = ?").run(id, userId);
  });
}

// ============================================================================
// TITLE PRESETS (Pre-saved Transaction Titles)
// ============================================================================

function mapSqliteTitlePreset(row: Record<string, unknown>): TitlePreset {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    type: row.type as TransactionType,
    title: String(row.title),
    default_amount:
      row.default_amount === null || row.default_amount === undefined
        ? null
        : roundMoney(Number(row.default_amount)),
    category_id: row.category_id ? String(row.category_id) : null,
    person_name: String(row.person_name ?? ""),
    created_at: String(row.created_at),
  };
}

export async function listTitlePresets(userId: string): Promise<TitlePreset[]> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("title_presets")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((p) => ({
      ...p,
      default_amount:
        p.default_amount === null || p.default_amount === undefined
          ? null
          : roundMoney(Number(p.default_amount)),
      person_name: String(p.person_name ?? ""),
    })) as TitlePreset[];
  }
  const db = getSqliteDb();
  const rows = db
    .prepare("SELECT * FROM title_presets WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as Record<string, unknown>[];
  return rows.map(mapSqliteTitlePreset);
}

export async function upsertTitlePreset(
  userId: string,
  input: {
    type: TransactionType;
    title: string;
    default_amount?: number | null;
    category_id?: string | null;
    person_name?: string;
  }
): Promise<TitlePreset> {
  const cleanTitle = input.title.trim();
  const defaultAmount =
    input.default_amount !== null && input.default_amount !== undefined && input.default_amount > 0
      ? roundMoney(input.default_amount)
      : null;
  const categoryId = input.type === "transfer" ? null : input.category_id || null;
  const personName = (input.person_name ?? "").trim();

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data: existing } = await sb
      .from("title_presets")
      .select("id")
      .eq("user_id", userId)
      .eq("type", input.type)
      .ilike("title", cleanTitle)
      .maybeSingle();

    if (existing) {
      const { data, error } = await sb
        .from("title_presets")
        .update({
          title: cleanTitle,
          default_amount: defaultAmount,
          category_id: categoryId,
          person_name: personName,
        })
        .eq("id", existing.id)
        .eq("user_id", userId)
        .select("*")
        .single();
      if (error || !data) throw new Error(error?.message || "อัปเดตรายการล่วงหน้าไม่สำเร็จ");
      return {
        ...data,
        default_amount: data.default_amount == null ? null : roundMoney(Number(data.default_amount)),
        person_name: String(data.person_name ?? ""),
      } as TitlePreset;
    }

    const { data, error } = await sb
      .from("title_presets")
      .insert({
        user_id: userId,
        type: input.type,
        title: cleanTitle,
        default_amount: defaultAmount,
        category_id: categoryId,
        person_name: personName,
      })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "บันทึกรายการล่วงหน้าไม่สำเร็จ");
    return {
      ...data,
      default_amount: data.default_amount == null ? null : roundMoney(Number(data.default_amount)),
      person_name: String(data.person_name ?? ""),
    } as TitlePreset;
  }

  const db = getSqliteDb();
  const existing = db
    .prepare(
      "SELECT id FROM title_presets WHERE user_id = ? AND type = ? AND LOWER(title) = LOWER(?)"
    )
    .get(userId, input.type, cleanTitle) as { id: string } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE title_presets
       SET title = ?, default_amount = ?, category_id = ?, person_name = ?
       WHERE id = ? AND user_id = ?`
    ).run(cleanTitle, defaultAmount, categoryId, personName, existing.id, userId);
    const updated = db
      .prepare("SELECT * FROM title_presets WHERE id = ?")
      .get(existing.id) as Record<string, unknown>;
    return mapSqliteTitlePreset(updated);
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO title_presets (id, user_id, type, title, default_amount, category_id, person_name, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId, input.type, cleanTitle, defaultAmount, categoryId, personName, now);
  const created = db
    .prepare("SELECT * FROM title_presets WHERE id = ?")
    .get(id) as Record<string, unknown>;
  return mapSqliteTitlePreset(created);
}

export async function deleteTitlePreset(userId: string, id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb
      .from("title_presets")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = getSqliteDb();
  db.prepare("DELETE FROM title_presets WHERE id = ? AND user_id = ?").run(id, userId);
}

// ============================================================================
// DEBTS & DEBT PAYMENTS
// ============================================================================

function mapSqliteDebt(row: Record<string, unknown>): Debt {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name),
    type: (row.type as DebtType) || "credit_card",
    creditor: String(row.creditor ?? ""),
    total_amount: roundMoney(Number(row.total_amount)),
    paid_amount: roundMoney(Number(row.paid_amount ?? 0)),
    due_date: row.due_date ? String(row.due_date) : null,
    interest_rate:
      row.interest_rate === null || row.interest_rate === undefined
        ? null
        : Number(row.interest_rate),
    note: String(row.note ?? ""),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapSqliteDebtPayment(row: Record<string, unknown>): DebtPayment {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    debt_id: String(row.debt_id),
    account_id: row.account_id ? String(row.account_id) : null,
    amount: roundMoney(Number(row.amount)),
    payment_date: String(row.payment_date),
    note: String(row.note ?? ""),
    created_at: String(row.created_at),
  };
}

export async function listDebts(userId: string): Promise<Debt[]> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("debts")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((d) => ({
      ...d,
      creditor: String(d.creditor ?? ""),
      total_amount: roundMoney(Number(d.total_amount)),
      paid_amount: roundMoney(Number(d.paid_amount ?? 0)),
      interest_rate: d.interest_rate == null ? null : Number(d.interest_rate),
      note: String(d.note ?? ""),
    })) as Debt[];
  }
  const db = getSqliteDb();
  const rows = db
    .prepare("SELECT * FROM debts WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as Record<string, unknown>[];
  return rows.map(mapSqliteDebt);
}

export async function createDebt(
  userId: string,
  input: {
    name: string;
    type: DebtType;
    creditor?: string;
    total_amount: number;
    paid_amount?: number;
    due_date?: string | null;
    interest_rate?: number | null;
    note?: string;
  }
): Promise<Debt> {
  const totalAmount = roundMoney(input.total_amount);
  const paidAmount = Math.max(0, roundMoney(input.paid_amount ?? 0));
  const dueDate = input.due_date || null;
  const interestRate = input.interest_rate ?? null;

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("debts")
      .insert({
        user_id: userId,
        name: input.name.trim(),
        type: input.type,
        creditor: (input.creditor ?? "").trim(),
        total_amount: totalAmount,
        paid_amount: paidAmount,
        due_date: dueDate,
        interest_rate: interestRate,
        note: (input.note ?? "").trim(),
      })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "เพิ่มรายการหนี้สินไม่สำเร็จ");
    return {
      ...data,
      creditor: String(data.creditor ?? ""),
      total_amount: roundMoney(Number(data.total_amount)),
      paid_amount: roundMoney(Number(data.paid_amount ?? 0)),
      interest_rate: data.interest_rate == null ? null : Number(data.interest_rate),
      note: String(data.note ?? ""),
    } as Debt;
  }

  const db = getSqliteDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO debts (id, user_id, name, type, creditor, total_amount, paid_amount, due_date, interest_rate, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    input.name.trim(),
    input.type,
    (input.creditor ?? "").trim(),
    totalAmount,
    paidAmount,
    dueDate,
    interestRate,
    (input.note ?? "").trim(),
    now,
    now
  );
  const row = db.prepare("SELECT * FROM debts WHERE id = ?").get(id) as Record<string, unknown>;
  return mapSqliteDebt(row);
}

export async function updateDebt(
  userId: string,
  id: string,
  input: {
    name: string;
    type: DebtType;
    creditor?: string;
    total_amount: number;
    paid_amount?: number;
    due_date?: string | null;
    interest_rate?: number | null;
    note?: string;
  }
): Promise<Debt> {
  const totalAmount = roundMoney(input.total_amount);
  const paidAmount = Math.max(0, roundMoney(input.paid_amount ?? 0));
  const dueDate = input.due_date || null;
  const interestRate = input.interest_rate ?? null;

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("debts")
      .update({
        name: input.name.trim(),
        type: input.type,
        creditor: (input.creditor ?? "").trim(),
        total_amount: totalAmount,
        paid_amount: paidAmount,
        due_date: dueDate,
        interest_rate: interestRate,
        note: (input.note ?? "").trim(),
      })
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "แก้ไขรายการหนี้สินไม่สำเร็จ");
    return {
      ...data,
      creditor: String(data.creditor ?? ""),
      total_amount: roundMoney(Number(data.total_amount)),
      paid_amount: roundMoney(Number(data.paid_amount ?? 0)),
      interest_rate: data.interest_rate == null ? null : Number(data.interest_rate),
      note: String(data.note ?? ""),
    } as Debt;
  }

  const db = getSqliteDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE debts
     SET name = ?, type = ?, creditor = ?, total_amount = ?, paid_amount = ?, due_date = ?, interest_rate = ?, note = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    input.name.trim(),
    input.type,
    (input.creditor ?? "").trim(),
    totalAmount,
    paidAmount,
    dueDate,
    interestRate,
    (input.note ?? "").trim(),
    now,
    id,
    userId
  );
  const row = db
    .prepare("SELECT * FROM debts WHERE id = ? AND user_id = ?")
    .get(id, userId) as Record<string, unknown> | undefined;
  if (!row) throw new Error("ไม่พบรายการหนี้สิน");
  return mapSqliteDebt(row);
}

export async function deleteDebt(userId: string, id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb.from("debts").delete().eq("id", id).eq("user_id", userId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = getSqliteDb();
  db.prepare("DELETE FROM debts WHERE id = ? AND user_id = ?").run(id, userId);
}

export async function listDebtPayments(userId: string): Promise<DebtPayment[]> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("debt_payments")
      .select("*")
      .eq("user_id", userId)
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((p) => ({
      ...p,
      amount: roundMoney(Number(p.amount)),
      note: String(p.note ?? ""),
    })) as DebtPayment[];
  }
  const db = getSqliteDb();
  const rows = db
    .prepare("SELECT * FROM debt_payments WHERE user_id = ? ORDER BY payment_date DESC, created_at DESC")
    .all(userId) as Record<string, unknown>[];
  return rows.map(mapSqliteDebtPayment);
}

export async function createDebtPayment(
  userId: string,
  input: {
    debt_id: string;
    account_id?: string | null;
    amount: number;
    payment_date: string;
    note?: string;
  }
): Promise<DebtPayment> {
  const amt = roundMoney(input.amount);
  const accountId = input.account_id || null;

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("debt_payments")
      .insert({
        user_id: userId,
        debt_id: input.debt_id,
        account_id: accountId,
        amount: amt,
        payment_date: input.payment_date,
        note: (input.note ?? "").trim(),
      })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "บันทึกการจ่ายหนี้ไม่สำเร็จ");
    return {
      ...data,
      amount: roundMoney(Number(data.amount)),
      note: String(data.note ?? ""),
    } as DebtPayment;
  }

  return runInSqliteTransaction((db) => {
    const debt = db
      .prepare("SELECT * FROM debts WHERE id = ? AND user_id = ?")
      .get(input.debt_id, userId) as Record<string, unknown> | undefined;
    if (!debt) throw new Error("ไม่พบรายการหนี้สิน");

    if (accountId) {
      const acc = db
        .prepare("SELECT id FROM accounts WHERE id = ? AND user_id = ?")
        .get(accountId, userId);
      if (!acc) throw new Error("ไม่พบบัญชีที่เลือก");
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO debt_payments (id, user_id, debt_id, account_id, amount, payment_date, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, userId, input.debt_id, accountId, amt, input.payment_date, (input.note ?? "").trim(), now);

    const nextPaid = roundMoney(Number(debt.paid_amount ?? 0) + amt);
    db.prepare("UPDATE debts SET paid_amount = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(
      nextPaid,
      now,
      input.debt_id,
      userId
    );

    if (accountId) {
      db.prepare("UPDATE accounts SET balance = ROUND(balance - ?, 2), updated_at = ? WHERE id = ?").run(
        amt,
        now,
        accountId
      );
    }

    const row = db
      .prepare("SELECT * FROM debt_payments WHERE id = ?")
      .get(id) as Record<string, unknown>;
    return mapSqliteDebtPayment(row);
  });
}

export async function deleteDebtPayment(userId: string, id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb
      .from("debt_payments")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return;
  }

  runInSqliteTransaction((db) => {
    const row = db
      .prepare("SELECT * FROM debt_payments WHERE id = ? AND user_id = ?")
      .get(id, userId) as Record<string, unknown> | undefined;
    if (!row) throw new Error("ไม่พบประวัติการจ่ายหนี้");
    const payment = mapSqliteDebtPayment(row);
    const now = new Date().toISOString();

    const debt = db
      .prepare("SELECT * FROM debts WHERE id = ? AND user_id = ?")
      .get(payment.debt_id, userId) as Record<string, unknown> | undefined;
    if (debt) {
      const nextPaid = Math.max(0, roundMoney(Number(debt.paid_amount ?? 0) - payment.amount));
      db.prepare("UPDATE debts SET paid_amount = ?, updated_at = ? WHERE id = ?").run(
        nextPaid,
        now,
        payment.debt_id
      );
    }

    if (payment.account_id) {
      db.prepare("UPDATE accounts SET balance = ROUND(balance + ?, 2), updated_at = ? WHERE id = ?").run(
        payment.amount,
        now,
        payment.account_id
      );
    }

    db.prepare("DELETE FROM debt_payments WHERE id = ? AND user_id = ?").run(id, userId);
  });
}

// ============================================================================
// MONTHLY BILLS & BILL PRESETS (แยกอิสระจากรายรับ–รายจ่ายและยอดบัญชี)
// ============================================================================

function computeDueDateForMonth(month: string, dueDay: number | null): string | null {
  if (!month || !dueDay) return null;
  const [y, m] = month.split("-").map(Number);
  const maxDay = new Date(y, m, 0).getDate();
  const clamped = Math.min(Math.max(1, dueDay), maxDay);
  return `${month}-${String(clamped).padStart(2, "0")}`;
}

function extractDayFromIso(dueDate?: string | null): number | null {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return null;
  const d = Number(dueDate.slice(8, 10));
  return d >= 1 && d <= 31 ? d : null;
}

function mapMonthlyBillRow(row: Record<string, unknown>): MonthlyBill {
  const month = String(row.month);
  const rawDay = row.due_day !== null && row.due_day !== undefined ? Number(row.due_day) : null;
  const rawDate = row.due_date ? String(row.due_date).slice(0, 10) : null;
  const dueDate = rawDate || computeDueDateForMonth(month, rawDay);
  const dueDay = rawDay ?? extractDayFromIso(dueDate);
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    month,
    title: String(row.title),
    amount: roundMoney(Number(row.amount)),
    due_day: dueDay,
    due_date: dueDate,
    category_id: row.category_id ? String(row.category_id) : null,
    person_name: String(row.person_name ?? ""),
    is_recurring: Boolean(row.is_recurring),
    is_paid: Boolean(row.is_paid),
    paid_amount:
      row.paid_amount !== null && row.paid_amount !== undefined
        ? roundMoney(Number(row.paid_amount))
        : null,
    paid_date: row.paid_date ? String(row.paid_date).slice(0, 10) : null,
    paid_account_id: null,
    paid_transaction_id: null,
    note: String(row.note ?? ""),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapBillPresetRow(row: Record<string, unknown>): BillPreset {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    title: String(row.title),
    default_amount:
      row.default_amount !== null && row.default_amount !== undefined
        ? roundMoney(Number(row.default_amount))
        : null,
    due_day: row.due_day !== null && row.due_day !== undefined ? Number(row.due_day) : null,
    person_name: String(row.person_name ?? ""),
    note: String(row.note ?? ""),
    created_at: String(row.created_at),
  };
}

export async function listBillPresets(userId: string): Promise<BillPreset[]> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("bill_presets")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => mapBillPresetRow(r as Record<string, unknown>));
  }
  const db = getSqliteDb();
  const rows = db
    .prepare("SELECT * FROM bill_presets WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as Record<string, unknown>[];
  return rows.map(mapBillPresetRow);
}

export async function upsertBillPreset(
  userId: string,
  input: {
    title: string;
    default_amount?: number | null;
    due_day?: number | null;
    person_name?: string;
    note?: string;
  }
): Promise<BillPreset> {
  const title = input.title.trim();
  const defaultAmount =
    input.default_amount !== null &&
    input.default_amount !== undefined &&
    input.default_amount > 0
      ? roundMoney(input.default_amount)
      : null;
  const dueDay =
    input.due_day !== null && input.due_day !== undefined && input.due_day >= 1 && input.due_day <= 31
      ? Math.trunc(input.due_day)
      : null;
  const personName = (input.person_name ?? "").trim();
  const note = (input.note ?? "").trim();

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("bill_presets")
      .upsert(
        {
          user_id: userId,
          title,
          default_amount: defaultAmount,
          due_day: dueDay,
          person_name: personName,
          note,
        },
        { onConflict: "user_id,title" }
      )
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "บันทึกรายการไว้ใช้ซ้ำไม่สำเร็จ");
    return mapBillPresetRow(data as Record<string, unknown>);
  }

  const db = getSqliteDb();
  const existing = db
    .prepare("SELECT * FROM bill_presets WHERE user_id = ? AND lower(title) = lower(?)")
    .get(userId, title) as Record<string, unknown> | undefined;

  if (existing) {
    db.prepare(
      `UPDATE bill_presets
       SET title = ?,
           default_amount = COALESCE(?, default_amount),
           due_day = COALESCE(?, due_day),
           person_name = CASE WHEN ? <> '' THEN ? ELSE person_name END,
           note = CASE WHEN ? <> '' THEN ? ELSE note END
       WHERE id = ? AND user_id = ?`
    ).run(
      title,
      defaultAmount,
      dueDay,
      personName,
      personName,
      note,
      note,
      String(existing.id),
      userId
    );
    const updated = db
      .prepare("SELECT * FROM bill_presets WHERE id = ?")
      .get(String(existing.id)) as Record<string, unknown>;
    return mapBillPresetRow(updated);
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO bill_presets (id, user_id, title, default_amount, due_day, person_name, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId, title, defaultAmount, dueDay, personName, note, now);
  const row = db.prepare("SELECT * FROM bill_presets WHERE id = ?").get(id) as Record<string, unknown>;
  return mapBillPresetRow(row);
}

export async function deleteBillPreset(userId: string, id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb
      .from("bill_presets")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = getSqliteDb();
  const res = db
    .prepare("DELETE FROM bill_presets WHERE id = ? AND user_id = ?")
    .run(id, userId);
  if (res.changes === 0) throw new Error("ไม่พบรายการที่บันทึกไว้");
}

export async function listMonthlyBills(userId: string): Promise<MonthlyBill[]> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("monthly_bills")
      .select("*")
      .eq("user_id", userId)
      .order("month", { ascending: false })
      .order("is_paid", { ascending: true })
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => mapMonthlyBillRow(r as Record<string, unknown>));
  }
  const db = getSqliteDb();
  const rows = db
    .prepare(
      `SELECT * FROM monthly_bills
       WHERE user_id = ?
       ORDER BY month DESC, is_paid ASC, COALESCE(due_date, '9999-99-99') ASC, created_at DESC`
    )
    .all(userId) as Record<string, unknown>[];
  return rows.map(mapMonthlyBillRow);
}

export async function createMonthlyBill(
  userId: string,
  input: {
    month: string;
    title: string;
    amount: number;
    due_day?: number | null;
    due_date?: string | null;
    category_id?: string | null;
    person_name?: string;
    is_recurring?: boolean;
    save_preset?: boolean;
    note?: string;
  }
): Promise<MonthlyBill> {
  const title = input.title.trim();
  const amount = roundMoney(input.amount);
  const dueDate =
    input.due_date && /^\d{4}-\d{2}-\d{2}$/.test(input.due_date)
      ? input.due_date
      : computeDueDateForMonth(input.month, input.due_day ?? null);
  const dueDay = extractDayFromIso(dueDate) ?? input.due_day ?? null;
  const personName = (input.person_name ?? "").trim();
  const isRecurring = input.is_recurring ?? input.save_preset ?? true;
  const note = (input.note ?? "").trim();

  if (input.save_preset) {
    await upsertBillPreset(userId, {
      title,
      default_amount: amount > 0 ? amount : null,
      due_day: dueDay,
      person_name: personName,
      note,
    });
  }

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("monthly_bills")
      .insert({
        user_id: userId,
        month: input.month,
        title,
        amount,
        due_day: dueDay,
        due_date: dueDate,
        category_id: null,
        person_name: personName,
        is_recurring: isRecurring,
        note,
      })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "เพิ่มรายการที่ต้องจ่ายไม่สำเร็จ");
    return mapMonthlyBillRow(data as Record<string, unknown>);
  }

  const db = getSqliteDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO monthly_bills
      (id, user_id, month, title, amount, due_day, due_date, category_id, person_name, is_recurring, is_paid, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 0, ?, ?, ?)`
  ).run(id, userId, input.month, title, amount, dueDay, dueDate, personName, isRecurring ? 1 : 0, note, now, now);

  const row = db.prepare("SELECT * FROM monthly_bills WHERE id = ?").get(id) as Record<string, unknown>;
  return mapMonthlyBillRow(row);
}

export async function updateMonthlyBill(
  userId: string,
  id: string,
  input: {
    month: string;
    title: string;
    amount: number;
    due_day?: number | null;
    due_date?: string | null;
    category_id?: string | null;
    person_name?: string;
    is_recurring?: boolean;
    save_preset?: boolean;
    note?: string;
  }
): Promise<MonthlyBill> {
  const title = input.title.trim();
  const amount = roundMoney(input.amount);
  const dueDate =
    input.due_date && /^\d{4}-\d{2}-\d{2}$/.test(input.due_date)
      ? input.due_date
      : computeDueDateForMonth(input.month, input.due_day ?? null);
  const dueDay = extractDayFromIso(dueDate) ?? input.due_day ?? null;
  const personName = (input.person_name ?? "").trim();
  const isRecurring = input.is_recurring ?? input.save_preset ?? true;
  const note = (input.note ?? "").trim();

  if (input.save_preset) {
    await upsertBillPreset(userId, {
      title,
      default_amount: amount > 0 ? amount : null,
      due_day: dueDay,
      person_name: personName,
      note,
    });
  }

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("monthly_bills")
      .update({
        month: input.month,
        title,
        amount,
        due_day: dueDay,
        due_date: dueDate,
        person_name: personName,
        is_recurring: isRecurring,
        note,
      })
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "แก้ไขรายการที่ต้องจ่ายไม่สำเร็จ");
    return mapMonthlyBillRow(data as Record<string, unknown>);
  }

  const db = getSqliteDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      `UPDATE monthly_bills
       SET month = ?, title = ?, amount = ?, due_day = ?, due_date = ?, person_name = ?, is_recurring = ?, note = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    )
    .run(input.month, title, amount, dueDay, dueDate, personName, isRecurring ? 1 : 0, note, now, id, userId);
  if (res.changes === 0) throw new Error("ไม่พบรายการที่ต้องจ่าย");
  const row = db
    .prepare("SELECT * FROM monthly_bills WHERE id = ? AND user_id = ?")
    .get(id, userId) as Record<string, unknown>;
  return mapMonthlyBillRow(row);
}

// Standalone checklist toggle: NEVER creates transactions or touches account balances
export async function payOrUnpayMonthlyBill(
  userId: string,
  id: string,
  input: {
    action: "pay" | "unpay" | "toggle";
    paid_date?: string;
  }
): Promise<{ bill: MonthlyBill }> {
  const allBills = await listMonthlyBills(userId);
  const existing = allBills.find((b) => b.id === id);
  if (!existing) throw new Error("ไม่พบรายการที่ต้องจ่าย");

  const nextPaid =
    input.action === "toggle" ? !existing.is_paid : input.action === "pay";
  const paidDate = nextPaid ? input.paid_date || new Date().toISOString().slice(0, 10) : null;
  const paidAmount = nextPaid ? roundMoney(existing.amount) : null;

  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { data, error } = await sb
      .from("monthly_bills")
      .update({
        is_paid: nextPaid,
        paid_amount: paidAmount,
        paid_date: paidDate,
        paid_account_id: null,
        paid_transaction_id: null,
      })
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "อัปเดตสถานะไม่สำเร็จ");
    return { bill: mapMonthlyBillRow(data as Record<string, unknown>) };
  }

  const db = getSqliteDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE monthly_bills
     SET is_paid = ?, paid_amount = ?, paid_date = ?, paid_account_id = NULL, paid_transaction_id = NULL, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(nextPaid ? 1 : 0, paidAmount, paidDate, now, id, userId);
  const row = db
    .prepare("SELECT * FROM monthly_bills WHERE id = ? AND user_id = ?")
    .get(id, userId) as Record<string, unknown>;
  return { bill: mapMonthlyBillRow(row) };
}

export async function copyRecurringBillsFromPrevMonth(
  userId: string,
  targetMonth: string
): Promise<MonthlyBill[]> {
  const prevMonth = shiftMonth(targetMonth, -1);
  const all = await listMonthlyBills(userId);
  const existingKeys = new Set(
    all
      .filter((b) => b.month === targetMonth)
      .map((b) => b.title.trim().toLowerCase().replace(/\s+/g, " "))
  );
  const sources = all.filter(
    (b) =>
      b.month === prevMonth &&
      b.is_recurring &&
      !existingKeys.has(b.title.trim().toLowerCase().replace(/\s+/g, " "))
  );

  const created: MonthlyBill[] = [];
  for (const s of sources) {
    const day = s.due_day ?? extractDayFromIso(s.due_date);
    const bill = await createMonthlyBill(userId, {
      month: targetMonth,
      title: s.title,
      amount: s.amount,
      due_day: day,
      due_date: computeDueDateForMonth(targetMonth, day),
      person_name: s.person_name,
      is_recurring: true,
      save_preset: false,
      note: s.note,
    });
    created.push(bill);
  }
  return created;
}

export async function importBillPresetsToMonth(
  userId: string,
  targetMonth: string
): Promise<MonthlyBill[]> {
  const [presets, all] = await Promise.all([
    listBillPresets(userId),
    listMonthlyBills(userId),
  ]);
  const existingKeys = new Set(
    all
      .filter((b) => b.month === targetMonth)
      .map((b) => b.title.trim().toLowerCase().replace(/\s+/g, " "))
  );
  const sources = presets.filter(
    (p) => !existingKeys.has(p.title.trim().toLowerCase().replace(/\s+/g, " "))
  );
  const created: MonthlyBill[] = [];
  for (const p of sources) {
    const bill = await createMonthlyBill(userId, {
      month: targetMonth,
      title: p.title,
      amount: p.default_amount ?? 0,
      due_day: p.due_day,
      due_date: computeDueDateForMonth(targetMonth, p.due_day),
      person_name: p.person_name,
      is_recurring: true,
      save_preset: false,
      note: p.note,
    });
    created.push(bill);
  }
  return created;
}

export async function deleteMonthlyBill(userId: string, id: string): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = await createSupabaseServerClient();
    const { error } = await sb
      .from("monthly_bills")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = getSqliteDb();
  const res = db
    .prepare("DELETE FROM monthly_bills WHERE id = ? AND user_id = ?")
    .run(id, userId);
  if (res.changes === 0) throw new Error("ไม่พบรายการที่ต้องจ่าย");
}

// ============================================================================
// FULL BACKUP EXPORT
// ============================================================================

export async function exportUserBackup(userId: string): Promise<BackupPayload> {
  const [
    accounts,
    categories,
    transactions,
    budgets,
    savings_goals,
    savings_transactions,
    title_presets,
    debts,
    debt_payments,
    monthly_bills,
    bill_presets,
  ] = await Promise.all([
    listAccounts(userId),
    listCategories(userId),
    listTransactions(userId),
    listBudgets(userId),
    listSavingsGoals(userId),
    listSavingsTransactions(userId),
    listTitlePresets(userId),
    listDebts(userId),
    listDebtPayments(userId),
    listMonthlyBills(userId),
    listBillPresets(userId),
  ]);

  return {
    version: "1.0",
    exported_at: new Date().toISOString(),
    accounts,
    categories,
    transactions,
    budgets,
    savings_goals,
    savings_transactions,
    title_presets,
    debts,
    debt_payments,
    monthly_bills,
    bill_presets,
  };
}
