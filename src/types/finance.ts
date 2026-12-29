export type AccountType = "cash" | "bank" | "ewallet" | "savings";
export type CategoryType = "income" | "expense";
export type TransactionType = "income" | "expense" | "transfer";
export type ThemePreference = "light" | "dark" | "system";
export type SavingsTxType = "deposit" | "withdraw";
export type SavingsGoalStatus = "active" | "completed" | "paused";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  currency: string;
  theme: ThemePreference;
  created_at: string;
  updated_at: string;
}

export interface Account {
  id: string;
  user_id: string;
  name: string;
  type: AccountType;
  balance: number;
  initial_balance: number;
  color: string;
  icon: string;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  user_id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  is_default: boolean;
  created_at: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  type: TransactionType;
  title: string;
  amount: number;
  transaction_date: string; // YYYY-MM-DD
  category_id: string | null;
  account_id: string;
  to_account_id: string | null;
  person_name: string;
  note: string;
  receipt_url: string | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
  // Joined display helpers (optional)
  category?: Category | null;
  account?: Account | null;
  to_account?: Account | null;
}

export interface Budget {
  id: string;
  user_id: string;
  category_id: string | null;
  month: string; // YYYY-MM
  amount: number;
  alert_threshold: number;
  created_at: string;
  updated_at: string;
  category?: Category | null;
  spent?: number;
}

export interface SavingsGoal {
  id: string;
  user_id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  target_date: string | null;
  linked_account_id: string | null;
  icon: string;
  color: string;
  status: SavingsGoalStatus;
  created_at: string;
  updated_at: string;
}

export interface SavingsTransaction {
  id: string;
  user_id: string;
  goal_id: string;
  account_id: string | null;
  amount: number;
  type: SavingsTxType;
  transaction_date: string;
  note: string;
  created_at: string;
  goal_name?: string;
  account_name?: string;
}

export type DebtType = "credit_card" | "installment" | "loan" | "personal" | "other";

export interface Debt {
  id: string;
  user_id: string;
  name: string;
  type: DebtType;
  creditor: string;
  total_amount: number;
  paid_amount: number;
  due_date: string | null;
  interest_rate: number | null;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface DebtPayment {
  id: string;
  user_id: string;
  debt_id: string;
  account_id: string | null;
  amount: number;
  payment_date: string;
  note: string;
  created_at: string;
}

export interface TitlePreset {
  id: string;
  user_id: string;
  type: TransactionType;
  title: string;
  default_amount: number | null;
  category_id: string | null;
  person_name: string;
  created_at: string;
}

export interface MonthlyBill {
  id: string;
  user_id: string;
  month: string; // YYYY-MM
  title: string;
  amount: number;
  due_day: number | null;
  due_date: string | null; // YYYY-MM-DD
  category_id: string | null;
  person_name: string;
  is_recurring: boolean;
  is_paid: boolean;
  paid_amount: number | null;
  paid_date: string | null;
  paid_account_id: string | null;
  paid_transaction_id: string | null;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface BillPreset {
  id: string;
  user_id: string;
  title: string;
  default_amount: number | null;
  due_day: number | null;
  person_name: string;
  note: string;
  created_at: string;
}

export interface BackupPayload {
  version: string;
  exported_at: string;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  savings_goals: SavingsGoal[];
  savings_transactions: SavingsTransaction[];
  title_presets?: TitlePreset[];
  debts?: Debt[];
  debt_payments?: DebtPayment[];
  monthly_bills?: MonthlyBill[];
  bill_presets?: BillPreset[];
}
