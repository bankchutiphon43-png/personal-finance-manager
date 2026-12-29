-- ============================================================================
-- Personal Finance Manager (Thai THB) - Supabase PostgreSQL Schema & RLS
-- Tables: users, accounts, categories, transactions, budgets,
--         savings_goals, savings_transactions
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. USERS PROFILE TABLE (linked 1:1 with Supabase auth.users)
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  currency text not null default 'THB',
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. ACCOUNTS TABLE
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  type text not null check (type in ('cash', 'bank', 'ewallet', 'savings')),
  balance numeric(14, 2) not null default 0,
  initial_balance numeric(14, 2) not null default 0,
  color text not null default '#2563EB',
  icon text not null default 'wallet',
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. CATEGORIES TABLE
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  type text not null check (type in ('income', 'expense')),
  icon text not null default 'tag',
  color text not null default '#2563EB',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, type, name)
);

-- 4. TRANSACTIONS TABLE
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('income', 'expense', 'transfer')),
  title text not null check (char_length(trim(title)) between 1 and 140),
  amount numeric(14, 2) not null check (amount > 0),
  transaction_date date not null default current_date,
  category_id uuid references public.categories(id) on delete set null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  to_account_id uuid references public.accounts(id) on delete set null,
  person_name text not null default '' check (char_length(person_name) <= 100),
  note text not null default '' check (char_length(note) <= 500),
  receipt_url text,
  idempotency_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transfer_requires_distinct_accounts check (
    (type <> 'transfer' and to_account_id is null)
    or (type = 'transfer' and to_account_id is not null and to_account_id <> account_id)
  )
);

create unique index if not exists idx_transactions_idempotency
  on public.transactions(user_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists idx_transactions_user_date
  on public.transactions(user_id, transaction_date desc, created_at desc);

create index if not exists idx_transactions_user_type
  on public.transactions(user_id, type);

create index if not exists idx_transactions_user_person
  on public.transactions(user_id, person_name)
  where person_name <> '';

-- 5. BUDGETS TABLE (category_id NULL = overall monthly budget)
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  category_id uuid references public.categories(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount numeric(14, 2) not null check (amount > 0),
  alert_threshold integer not null default 80 check (alert_threshold between 50 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_budgets_unique_month_category
  on public.budgets(user_id, month, coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- 6. SAVINGS GOALS TABLE
create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  target_amount numeric(14, 2) not null check (target_amount > 0),
  current_amount numeric(14, 2) not null default 0 check (current_amount >= 0),
  target_date date,
  linked_account_id uuid references public.accounts(id) on delete set null,
  icon text not null default 'piggy-bank',
  color text not null default '#059669',
  status text not null default 'active' check (status in ('active', 'completed', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. SAVINGS TRANSACTIONS TABLE
create table if not exists public.savings_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  goal_id uuid not null references public.savings_goals(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete set null,
  amount numeric(14, 2) not null check (amount > 0),
  type text not null default 'deposit' check (type in ('deposit', 'withdraw')),
  transaction_date date not null default current_date,
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now()
);

create index if not exists idx_savings_tx_user_goal
  on public.savings_transactions(user_id, goal_id, transaction_date desc);

-- 8. TITLE PRESETS TABLE (Pre-saved favorite transaction titles per user & type)
create table if not exists public.title_presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('income', 'expense', 'transfer')),
  title text not null check (char_length(trim(title)) between 1 and 140),
  default_amount numeric(14, 2) check (default_amount is null or default_amount > 0),
  category_id uuid references public.categories(id) on delete set null,
  person_name text not null default '' check (char_length(person_name) <= 100),
  created_at timestamptz not null default now(),
  unique (user_id, type, title)
);

create index if not exists idx_title_presets_user_type
  on public.title_presets(user_id, type, created_at desc);

-- 9. DEBTS TABLE
create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  type text not null default 'credit_card' check (type in ('credit_card', 'installment', 'loan', 'personal', 'other')),
  creditor text not null default '' check (char_length(creditor) <= 100),
  total_amount numeric(14, 2) not null check (total_amount > 0),
  paid_amount numeric(14, 2) not null default 0 check (paid_amount >= 0),
  due_date date,
  interest_rate numeric(5, 2) check (interest_rate is null or (interest_rate >= 0 and interest_rate <= 100)),
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. DEBT PAYMENTS TABLE
create table if not exists public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  debt_id uuid not null references public.debts(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete set null,
  amount numeric(14, 2) not null check (amount > 0),
  payment_date date not null default current_date,
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now()
);

create index if not exists idx_debt_payments_user_debt
  on public.debt_payments(user_id, debt_id, payment_date desc);

-- ============================================================================
-- TRIGGERS: UPDATED_AT, NEW USER SEEDING, AUTOMATIC BALANCE CALCULATION
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_users_updated_at on public.users;
create trigger trg_users_updated_at before update on public.users
  for each row execute function public.set_updated_at();

drop trigger if exists trg_accounts_updated_at on public.accounts;
create trigger trg_accounts_updated_at before update on public.accounts
  for each row execute function public.set_updated_at();

drop trigger if exists trg_transactions_updated_at on public.transactions;
create trigger trg_transactions_updated_at before update on public.transactions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_budgets_updated_at on public.budgets;
create trigger trg_budgets_updated_at before update on public.budgets
  for each row execute function public.set_updated_at();

drop trigger if exists trg_savings_goals_updated_at on public.savings_goals;
create trigger trg_savings_goals_updated_at before update on public.savings_goals
  for each row execute function public.set_updated_at();

-- Auto-create user profile and default Thai categories on auth signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;

  -- Default Income Categories
  insert into public.categories (user_id, name, type, icon, color, is_default) values
    (new.id, 'เงินเดือน', 'income', 'briefcase', '#059669', true),
    (new.id, 'OT', 'income', 'clock', '#0D9488', true),
    (new.id, 'โบนัส', 'income', 'gift', '#10B981', true),
    (new.id, 'รายได้เสริม', 'income', 'sparkles', '#2563EB', true),
    (new.id, 'อื่น ๆ', 'income', 'plus-circle', '#64748B', true)
  on conflict (user_id, type, name) do nothing;

  -- Default Expense Categories
  insert into public.categories (user_id, name, type, icon, color, is_default) values
    (new.id, 'อาหาร', 'expense', 'utensils', '#F97316', true),
    (new.id, 'เดินทาง', 'expense', 'car', '#2563EB', true),
    (new.id, 'ที่พัก', 'expense', 'home', '#4F46E5', true),
    (new.id, 'ค่าน้ำ / ค่าไฟ', 'expense', 'zap', '#EAB308', true),
    (new.id, 'โทรศัพท์ / อินเทอร์เน็ต', 'expense', 'wifi', '#0EA5E9', true),
    (new.id, 'ช้อปปิ้ง', 'expense', 'shopping-bag', '#EC4899', true),
    (new.id, 'สุขภาพ', 'expense', 'heart-pulse', '#EF4444', true),
    (new.id, 'บันเทิง', 'expense', 'film', '#8B5CF6', true),
    (new.id, 'หนี้สิน', 'expense', 'credit-card', '#DC2626', true),
    (new.id, 'อื่น ๆ', 'expense', 'more-horizontal', '#64748B', true)
  on conflict (user_id, type, name) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Automatic Account Balance Sync for Transactions (INSERT / UPDATE / DELETE)
create or replace function public.sync_account_balance_on_transaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Reverse OLD impact on UPDATE or DELETE
  if (tg_op = 'DELETE' or tg_op = 'UPDATE') then
    if old.type = 'income' then
      update public.accounts set balance = balance - old.amount where id = old.account_id;
    elsif old.type = 'expense' then
      update public.accounts set balance = balance + old.amount where id = old.account_id;
    elsif old.type = 'transfer' then
      update public.accounts set balance = balance + old.amount where id = old.account_id;
      if old.to_account_id is not null then
        update public.accounts set balance = balance - old.amount where id = old.to_account_id;
      end if;
    end if;
  end if;

  -- Apply NEW impact on INSERT or UPDATE
  if (tg_op = 'INSERT' or tg_op = 'UPDATE') then
    if new.type = 'income' then
      update public.accounts set balance = balance + new.amount where id = new.account_id;
    elsif new.type = 'expense' then
      update public.accounts set balance = balance - new.amount where id = new.account_id;
    elsif new.type = 'transfer' then
      update public.accounts set balance = balance - new.amount where id = new.account_id;
      if new.to_account_id is not null then
        update public.accounts set balance = balance + new.amount where id = new.to_account_id;
      end if;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_account_balance on public.transactions;
create trigger trg_sync_account_balance
  after insert or update or delete on public.transactions
  for each row execute function public.sync_account_balance_on_transaction();

-- Automatic Savings Goal & Optional Source Account Sync
create or replace function public.sync_savings_on_transaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_delta numeric(14,2);
begin
  if tg_op = 'INSERT' then
    v_delta := case when new.type = 'deposit' then new.amount else -new.amount end;
    update public.savings_goals
    set current_amount = greatest(0, current_amount + v_delta),
        status = case when (current_amount + v_delta) >= target_amount then 'completed' else 'active' end
    where id = new.goal_id;

    if new.account_id is not null then
      update public.accounts
      set balance = balance - v_delta
      where id = new.account_id;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    v_delta := case when old.type = 'deposit' then -old.amount else old.amount end;
    update public.savings_goals
    set current_amount = greatest(0, current_amount + v_delta),
        status = case when (current_amount + v_delta) >= target_amount then 'completed' else 'active' end
    where id = old.goal_id;

    if old.account_id is not null then
      update public.accounts
      set balance = balance - v_delta
      where id = old.account_id;
    end if;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_sync_savings_tx on public.savings_transactions;
create trigger trg_sync_savings_tx
  after insert or delete on public.savings_transactions
  for each row execute function public.sync_savings_on_transaction();

drop trigger if exists trg_debts_updated_at on public.debts;
create trigger trg_debts_updated_at before update on public.debts
  for each row execute function public.set_updated_at();

-- Automatic Debt Paid Amount & Optional Source Account Sync
create or replace function public.sync_debt_on_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.debts
    set paid_amount = greatest(0, paid_amount + new.amount)
    where id = new.debt_id;

    if new.account_id is not null then
      update public.accounts
      set balance = balance - new.amount
      where id = new.account_id;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    update public.debts
    set paid_amount = greatest(0, paid_amount - old.amount)
    where id = old.debt_id;

    if old.account_id is not null then
      update public.accounts
      set balance = balance + old.amount
      where id = old.account_id;
    end if;
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_sync_debt_payment on public.debt_payments;
create trigger trg_sync_debt_payment
  after insert or delete on public.debt_payments
  for each row execute function public.sync_debt_on_payment();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES - STRICT PER-USER ISOLATION
-- ============================================================================

alter table public.users enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;
alter table public.savings_goals enable row level security;
alter table public.savings_transactions enable row level security;
alter table public.title_presets enable row level security;
alter table public.debts enable row level security;
alter table public.debt_payments enable row level security;

-- USERS
create policy "users_select_own" on public.users
  for select using (auth.uid() = id);
create policy "users_insert_own" on public.users
  for insert with check (auth.uid() = id);
create policy "users_update_own" on public.users
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- ACCOUNTS
create policy "accounts_select_own" on public.accounts
  for select using (auth.uid() = user_id);
create policy "accounts_insert_own" on public.accounts
  for insert with check (auth.uid() = user_id);
create policy "accounts_update_own" on public.accounts
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "accounts_delete_own" on public.accounts
  for delete using (auth.uid() = user_id);

-- CATEGORIES
create policy "categories_select_own" on public.categories
  for select using (auth.uid() = user_id);
create policy "categories_insert_own" on public.categories
  for insert with check (auth.uid() = user_id);
create policy "categories_update_own" on public.categories
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "categories_delete_own" on public.categories
  for delete using (auth.uid() = user_id);

-- TRANSACTIONS (also verify referenced accounts belong to auth.uid())
create policy "transactions_select_own" on public.transactions
  for select using (auth.uid() = user_id);
create policy "transactions_insert_own" on public.transactions
  for insert with check (
    auth.uid() = user_id
    and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid())
    and (to_account_id is null or exists (select 1 from public.accounts a where a.id = to_account_id and a.user_id = auth.uid()))
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id and c.user_id = auth.uid()))
  );
create policy "transactions_update_own" on public.transactions
  for update using (auth.uid() = user_id) with check (
    auth.uid() = user_id
    and exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid())
    and (to_account_id is null or exists (select 1 from public.accounts a where a.id = to_account_id and a.user_id = auth.uid()))
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id and c.user_id = auth.uid()))
  );
create policy "transactions_delete_own" on public.transactions
  for delete using (auth.uid() = user_id);

-- BUDGETS
create policy "budgets_select_own" on public.budgets
  for select using (auth.uid() = user_id);
create policy "budgets_insert_own" on public.budgets
  for insert with check (
    auth.uid() = user_id
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id and c.user_id = auth.uid()))
  );
create policy "budgets_update_own" on public.budgets
  for update using (auth.uid() = user_id) with check (
    auth.uid() = user_id
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id and c.user_id = auth.uid()))
  );
create policy "budgets_delete_own" on public.budgets
  for delete using (auth.uid() = user_id);

-- SAVINGS GOALS
create policy "savings_goals_select_own" on public.savings_goals
  for select using (auth.uid() = user_id);
create policy "savings_goals_insert_own" on public.savings_goals
  for insert with check (auth.uid() = user_id);
create policy "savings_goals_update_own" on public.savings_goals
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "savings_goals_delete_own" on public.savings_goals
  for delete using (auth.uid() = user_id);

-- SAVINGS TRANSACTIONS
create policy "savings_transactions_select_own" on public.savings_transactions
  for select using (auth.uid() = user_id);
create policy "savings_transactions_insert_own" on public.savings_transactions
  for insert with check (
    auth.uid() = user_id
    and exists (select 1 from public.savings_goals g where g.id = goal_id and g.user_id = auth.uid())
    and (account_id is null or exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()))
  );
create policy "savings_transactions_delete_own" on public.savings_transactions
  for delete using (auth.uid() = user_id);

-- TITLE PRESETS
create policy "title_presets_select_own" on public.title_presets
  for select using (auth.uid() = user_id);
create policy "title_presets_insert_own" on public.title_presets
  for insert with check (
    auth.uid() = user_id
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id and c.user_id = auth.uid()))
  );
create policy "title_presets_update_own" on public.title_presets
  for update using (auth.uid() = user_id) with check (
    auth.uid() = user_id
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id and c.user_id = auth.uid()))
  );
create policy "title_presets_delete_own" on public.title_presets
  for delete using (auth.uid() = user_id);

-- DEBTS
create policy "debts_select_own" on public.debts
  for select using (auth.uid() = user_id);
create policy "debts_insert_own" on public.debts
  for insert with check (auth.uid() = user_id);
create policy "debts_update_own" on public.debts
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "debts_delete_own" on public.debts
  for delete using (auth.uid() = user_id);

-- DEBT PAYMENTS
create policy "debt_payments_select_own" on public.debt_payments
  for select using (auth.uid() = user_id);
create policy "debt_payments_insert_own" on public.debt_payments
  for insert with check (
    auth.uid() = user_id
    and exists (select 1 from public.debts d where d.id = debt_id and d.user_id = auth.uid())
    and (account_id is null or exists (select 1 from public.accounts a where a.id = account_id and a.user_id = auth.uid()))
  );
create policy "debt_payments_delete_own" on public.debt_payments
  for delete using (auth.uid() = user_id);

-- MONTHLY BILLS (รายการที่ต้องจ่ายประจำเดือน — แยกอิสระจากรายรับ–รายจ่าย)
create table if not exists public.monthly_bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  title text not null,
  amount numeric(14,2) not null check (amount >= 0),
  due_day int check (due_day is null or (due_day >= 1 and due_day <= 31)),
  due_date date,
  category_id uuid references public.categories(id) on delete set null,
  person_name text not null default '',
  is_recurring boolean not null default true,
  is_paid boolean not null default false,
  paid_amount numeric(14,2) check (paid_amount is null or paid_amount >= 0),
  paid_date date,
  paid_account_id uuid references public.accounts(id) on delete set null,
  paid_transaction_id uuid references public.transactions(id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_monthly_bills_user_month
  on public.monthly_bills(user_id, month, is_paid, due_day);

drop trigger if exists trg_monthly_bills_updated_at on public.monthly_bills;
create trigger trg_monthly_bills_updated_at before update on public.monthly_bills
  for each row execute function public.set_updated_at();

alter table public.monthly_bills enable row level security;

create policy "monthly_bills_select_own" on public.monthly_bills
  for select using (auth.uid() = user_id);
create policy "monthly_bills_insert_own" on public.monthly_bills
  for insert with check (auth.uid() = user_id);
create policy "monthly_bills_update_own" on public.monthly_bills
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "monthly_bills_delete_own" on public.monthly_bills
  for delete using (auth.uid() = user_id);

-- BILL PRESETS (รายการที่ต้องจ่ายที่บันทึกไว้ใช้ซ้ำในเดือนถัดไป)
create table if not exists public.bill_presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  default_amount numeric(14,2) check (default_amount is null or default_amount > 0),
  due_day int check (due_day is null or (due_day >= 1 and due_day <= 31)),
  person_name text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, title)
);

create index if not exists idx_bill_presets_user
  on public.bill_presets(user_id, created_at desc);

alter table public.bill_presets enable row level security;

create policy "bill_presets_select_own" on public.bill_presets
  for select using (auth.uid() = user_id);
create policy "bill_presets_insert_own" on public.bill_presets
  for insert with check (auth.uid() = user_id);
create policy "bill_presets_update_own" on public.bill_presets
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "bill_presets_delete_own" on public.bill_presets
  for delete using (auth.uid() = user_id);

-- ============================================================================
-- STORAGE BUCKET FOR RECEIPT IMAGES (Private per-user folder)
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy "receipts_select_own" on storage.objects
  for select using (bucket_id = 'receipts' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "receipts_insert_own" on storage.objects
  for insert with check (bucket_id = 'receipts' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "receipts_delete_own" on storage.objects
  for delete using (bucket_id = 'receipts' and auth.uid()::text = (storage.foldername(name))[1]);
