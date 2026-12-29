import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "finance.db");

let dbInstance: DatabaseSync | null = null;

export function getSqliteDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);

  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'THB',
      theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('cash', 'bank', 'ewallet', 'savings')),
      balance REAL NOT NULL DEFAULT 0,
      initial_balance REAL NOT NULL DEFAULT 0,
      color TEXT NOT NULL DEFAULT '#2563EB',
      icon TEXT NOT NULL DEFAULT 'wallet',
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      icon TEXT NOT NULL DEFAULT 'tag',
      color TEXT NOT NULL DEFAULT '#2563EB',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, type, name)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer')),
      title TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      transaction_date TEXT NOT NULL,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      to_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
      person_name TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      receipt_url TEXT,
      idempotency_key TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_idempotency
      ON transactions(user_id, idempotency_key)
      WHERE idempotency_key IS NOT NULL;

    CREATE INDEX IF NOT EXISTS idx_tx_user_date
      ON transactions(user_id, transaction_date DESC, created_at DESC);

    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category_id TEXT REFERENCES categories(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      alert_threshold INTEGER NOT NULL DEFAULT 80,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_unique
      ON budgets(user_id, month, COALESCE(category_id, '__OVERALL__'));

    CREATE TABLE IF NOT EXISTS savings_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      target_amount REAL NOT NULL CHECK (target_amount > 0),
      current_amount REAL NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
      target_date TEXT,
      linked_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
      icon TEXT NOT NULL DEFAULT 'piggy-bank',
      color TEXT NOT NULL DEFAULT '#059669',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS savings_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      goal_id TEXT NOT NULL REFERENCES savings_goals(id) ON DELETE CASCADE,
      account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      type TEXT NOT NULL DEFAULT 'deposit' CHECK (type IN ('deposit', 'withdraw')),
      transaction_date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_savings_tx_user_goal
      ON savings_transactions(user_id, goal_id, transaction_date DESC);

    CREATE TABLE IF NOT EXISTS title_presets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer')),
      title TEXT NOT NULL,
      default_amount REAL CHECK (default_amount IS NULL OR default_amount > 0),
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      person_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, type, title)
    );

    CREATE INDEX IF NOT EXISTS idx_title_presets_user_type
      ON title_presets(user_id, type, created_at DESC);

    CREATE TABLE IF NOT EXISTS debts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'credit_card' CHECK (type IN ('credit_card', 'installment', 'loan', 'personal', 'other')),
      creditor TEXT NOT NULL DEFAULT '',
      total_amount REAL NOT NULL CHECK (total_amount > 0),
      paid_amount REAL NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
      due_date TEXT,
      interest_rate REAL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS debt_payments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      debt_id TEXT NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
      account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      payment_date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_debt_payments_user_debt
      ON debt_payments(user_id, debt_id, payment_date DESC);

    CREATE TABLE IF NOT EXISTS monthly_bills (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      title TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount >= 0),
      due_day INTEGER CHECK (due_day IS NULL OR (due_day >= 1 AND due_day <= 31)),
      due_date TEXT,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      person_name TEXT NOT NULL DEFAULT '',
      is_recurring INTEGER NOT NULL DEFAULT 1,
      is_paid INTEGER NOT NULL DEFAULT 0,
      paid_amount REAL CHECK (paid_amount IS NULL OR paid_amount >= 0),
      paid_date TEXT,
      paid_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
      paid_transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_monthly_bills_user_month
      ON monthly_bills(user_id, month, is_paid, due_day);

    CREATE TABLE IF NOT EXISTS bill_presets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      default_amount REAL CHECK (default_amount IS NULL OR default_amount > 0),
      due_day INTEGER CHECK (due_day IS NULL OR (due_day >= 1 AND due_day <= 31)),
      person_name TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, title)
    );

    CREATE INDEX IF NOT EXISTS idx_bill_presets_user
      ON bill_presets(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe migration for existing SQLite databases created before person_name or due_date existed
  const txCols = db.prepare("PRAGMA table_info(transactions)").all() as Array<{ name: string }>;
  if (!txCols.some((c) => c.name === "person_name")) {
    db.exec("ALTER TABLE transactions ADD COLUMN person_name TEXT NOT NULL DEFAULT '';");
  }
  const billCols = db.prepare("PRAGMA table_info(monthly_bills)").all() as Array<{ name: string }>;
  if (!billCols.some((c) => c.name === "due_date")) {
    db.exec("ALTER TABLE monthly_bills ADD COLUMN due_date TEXT;");
  }

  dbInstance = db;
  return db;
}

export function runInSqliteTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getSqliteDb();
  db.exec("BEGIN IMMEDIATE;");
  try {
    const result = fn(db);
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}
