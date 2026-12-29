"use client";

import type { User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
} from "@/lib/firebase/client";
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from "@/lib/constants";
import { getDueDateISO, normalizeBillTitle } from "@/lib/bill-sync";
import { getTodayISO, roundMoney } from "@/lib/format";
import type {
  Account,
  BackupPayload,
  BillPreset,
  Budget,
  Category,
  Debt,
  DebtPayment,
  MonthlyBill,
  SavingsGoal,
  SavingsTransaction,
  ThemePreference,
  TitlePreset,
  Transaction,
  UserProfile,
} from "@/types/finance";

function newId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function nowISO(): string {
  return new Date().toISOString();
}

function extractDueDay(dueDate: string | null | undefined): number | null {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return null;
  const d = Number(dueDate.slice(8, 10));
  return Number.isInteger(d) && d >= 1 && d <= 31 ? d : null;
}

function shiftMonthStr(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function userCol(uid: string, name: string) {
  return collection(db, "users", uid, name);
}

function userDoc(uid: string, name: string, id: string) {
  return doc(db, "users", uid, name, id);
}

export async function ensureUserBootstrap(firebaseUser: User): Promise<UserProfile> {
  const uid = firebaseUser.uid;
  const profileRef = doc(db, "users", uid);
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(profileRef);
    if (snap.exists()) {
      const d = snap.data();
      return {
        id: uid,
        email: String(d.email || firebaseUser.email || ""),
        full_name: String(d.full_name || firebaseUser.displayName || "ผู้ใช้งาน"),
        currency: String(d.currency || "THB"),
        theme: (d.theme as ThemePreference) || "system",
        created_at: String(d.created_at || nowISO()),
        updated_at: String(d.updated_at || nowISO()),
      };
    }

    const now = nowISO();
    const email = (firebaseUser.email || `${uid}@moneyflow.app`).trim().toLowerCase();
    const full_name = (firebaseUser.displayName || email.split("@")[0] || "ผู้ใช้งาน").slice(0, 120);
    const profileDoc = {
      uid,
      email,
      full_name,
      currency: "THB",
      theme: "system" as ThemePreference,
      created_at: now,
      updated_at: now,
    };

    const batch = writeBatch(db);
    batch.set(profileRef, profileDoc);

    for (const cat of [...DEFAULT_INCOME_CATEGORIES, ...DEFAULT_EXPENSE_CATEGORIES]) {
      const id = newId("cat");
      batch.set(userDoc(uid, "categories", id), {
        id,
        user_id: uid,
        name: cat.name,
        type: cat.type,
        icon: cat.icon,
        color: cat.color,
        is_default: true,
        created_at: now,
      });
    }

    await batch.commit();

    return {
      id: uid,
      email: profileDoc.email,
      full_name: profileDoc.full_name,
      currency: profileDoc.currency,
      theme: profileDoc.theme,
      created_at: now,
      updated_at: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface FinanceStreamCallbacks {
  onProfile: (profile: UserProfile) => void;
  onAccounts: (items: Account[]) => void;
  onCategories: (items: Category[]) => void;
  onTransactions: (items: Transaction[]) => void;
  onBudgets: (items: Budget[]) => void;
  onSavingsGoals: (items: SavingsGoal[]) => void;
  onSavingsTransactions: (items: SavingsTransaction[]) => void;
  onTitlePresets: (items: TitlePreset[]) => void;
  onDebts: (items: Debt[]) => void;
  onDebtPayments: (items: DebtPayment[]) => void;
  onMonthlyBills: (items: MonthlyBill[]) => void;
  onBillPresets: (items: BillPreset[]) => void;
  onReady: () => void;
  onError: (msg: string) => void;
}

export function subscribeUserFinanceData(
  uid: string,
  cb: FinanceStreamCallbacks
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];
  let remainingInitial = 12;
  let markedReady = false;
  const markOne = () => {
    remainingInitial -= 1;
    if (!markedReady && remainingInitial <= 0) {
      markedReady = true;
      cb.onReady();
    }
  };

  const onErr = (path: string, err: unknown) => {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (wrapped) {
      cb.onError(
        wrapped instanceof Error ? wrapped.message : "ไม่สามารถเชื่อมต่อฐานข้อมูลคลาวด์ได้"
      );
    }
  };

  // Profile doc
  unsubs.push(
    onSnapshot(
      doc(db, "users", uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          cb.onProfile({
            id: uid,
            email: String(d.email || ""),
            full_name: String(d.full_name || "ผู้ใช้งาน"),
            currency: String(d.currency || "THB"),
            theme: (d.theme as ThemePreference) || "system",
            created_at: String(d.created_at || ""),
            updated_at: String(d.updated_at || ""),
          });
        }
        markOne();
      },
      (err) => onErr(`users/${uid}`, err)
    )
  );

  // Accounts
  unsubs.push(
    onSnapshot(
      userCol(uid, "accounts"),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as Account)
          .filter((a) => !a.is_archived)
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        cb.onAccounts(items);
        markOne();
      },
      (err) => onErr(`users/${uid}/accounts`, err)
    )
  );

  // Categories
  unsubs.push(
    onSnapshot(
      userCol(uid, "categories"),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as Category)
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        cb.onCategories(items);
        markOne();
      },
      (err) => onErr(`users/${uid}/categories`, err)
    )
  );

  // Transactions
  unsubs.push(
    onSnapshot(
      userCol(uid, "transactions"),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as Transaction)
          .sort((a, b) => {
            const cmp = b.transaction_date.localeCompare(a.transaction_date);
            return cmp !== 0 ? cmp : b.created_at.localeCompare(a.created_at);
          });
        cb.onTransactions(items);
        markOne();
      },
      (err) => onErr(`users/${uid}/transactions`, err)
    )
  );

  // Budgets
  unsubs.push(
    onSnapshot(
      userCol(uid, "budgets"),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as Budget)
          .sort((a, b) => b.month.localeCompare(a.month));
        cb.onBudgets(items);
        markOne();
      },
      (err) => onErr(`users/${uid}/budgets`, err)
    )
  );

  // Savings Goals
  unsubs.push(
    onSnapshot(
      userCol(uid, "savings_goals"),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as SavingsGoal)
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        cb.onSavingsGoals(items);
        markOne();
      },
      (err) => onErr(`users/${uid}/savings_goals`, err)
    )
  );

  // Savings Transactions
  unsubs.push(
    onSnapshot(
      userCol(uid, "savings_transactions"),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as SavingsTransaction)
          .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date));
        cb.onSavingsTransactions(items);
        markOne();
      },
      (err) => onErr(`users/${uid}/savings_transactions`, err)
    )
  );

  // Title Presets
  unsubs.push(
    onSnapshot(
      userCol(uid, "title_presets"),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as TitlePreset)
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        cb.onTitlePresets(items);
        markOne();
      },
      (err) => onErr(`users/${uid}/title_presets`, err)
    )
  );

  // Debts
  unsubs.push(
    onSnapshot(
      userCol(uid, "debts"),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as Debt)
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        cb.onDebts(items);
        markOne();
      },
      (err) => onErr(`users/${uid}/debts`, err)
    )
  );

  // Debt Payments
  unsubs.push(
    onSnapshot(
      userCol(uid, "debt_payments"),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as DebtPayment)
          .sort((a, b) => b.payment_date.localeCompare(a.payment_date));
        cb.onDebtPayments(items);
        markOne();
      },
      (err) => onErr(`users/${uid}/debt_payments`, err)
    )
  );

  // Monthly Bills
  unsubs.push(
    onSnapshot(
      userCol(uid, "monthly_bills"),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as MonthlyBill)
          .sort((a, b) => b.month.localeCompare(a.month));
        cb.onMonthlyBills(items);
        markOne();
      },
      (err) => onErr(`users/${uid}/monthly_bills`, err)
    )
  );

  // Bill Presets
  unsubs.push(
    onSnapshot(
      userCol(uid, "bill_presets"),
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as BillPreset)
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        cb.onBillPresets(items);
        markOne();
      },
      (err) => onErr(`users/${uid}/bill_presets`, err)
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}

async function requireSignedInUid(): Promise<string> {
  if (auth.currentUser) return auth.currentUser.uid;
  const res = await signInWithGoogle();
  if (!res.user) {
    throw new Error(res.errorMessage || "กรุณาเข้าสู่ระบบด้วย Google ก่อนบันทึกข้อมูล");
  }
  await ensureUserBootstrap(res.user);
  return res.user.uid;
}

async function applyAccountDelta(uid: string, accountId: string, delta: number): Promise<void> {
  if (!accountId || !Number.isFinite(delta) || delta === 0) return;
  const ref = userDoc(uid, "accounts", accountId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const cur = snap.data() as Account;
  await updateDoc(ref, {
    balance: roundMoney(Number(cur.balance || 0) + delta),
    updated_at: nowISO(),
  });
}

async function applyTxEffect(uid: string, tx: Transaction, dir: 1 | -1): Promise<void> {
  const amt = roundMoney(tx.amount) * dir;
  if (tx.type === "income") {
    await applyAccountDelta(uid, tx.account_id, amt);
  } else if (tx.type === "expense") {
    await applyAccountDelta(uid, tx.account_id, -amt);
  } else if (tx.type === "transfer") {
    await applyAccountDelta(uid, tx.account_id, -amt);
    if (tx.to_account_id) {
      await applyAccountDelta(uid, tx.to_account_id, amt);
    }
  }
}

async function upsertBillPresetDoc(
  uid: string,
  input: {
    title: string;
    default_amount: number | null;
    due_day: number | null;
    person_name: string;
    note: string;
  }
): Promise<BillPreset> {
  const title = input.title.trim();
  const norm = normalizeBillTitle(title);
  const existingSnap = await getDocs(userCol(uid, "bill_presets"));
  const hit = existingSnap.docs.find(
    (d) => normalizeBillTitle((d.data() as BillPreset).title) === norm
  );
  if (hit) {
    const cur = hit.data() as BillPreset;
    const updated: BillPreset = {
      ...cur,
      title,
      default_amount: input.default_amount !== null ? roundMoney(input.default_amount) : cur.default_amount,
      due_day: input.due_day !== null ? input.due_day : cur.due_day,
      person_name: input.person_name || cur.person_name,
      note: input.note || cur.note,
    };
    await setDoc(userDoc(uid, "bill_presets", cur.id), updated);
    return updated;
  }
  const id = newId("bp");
  const docData: BillPreset = {
    id,
    user_id: uid,
    title,
    default_amount: input.default_amount !== null ? roundMoney(input.default_amount) : null,
    due_day: input.due_day,
    person_name: input.person_name || "",
    note: input.note || "",
    created_at: nowISO(),
  };
  await setDoc(userDoc(uid, "bill_presets", id), docData);
  return docData;
}

export async function firebaseApiRequest<T = unknown>(
  url: string,
  options?: RequestInit
): Promise<T> {
  const rawMethod = (options?.method || "GET").toUpperCase();
  const method = rawMethod === "PUT" ? "PATCH" : rawMethod;
  const body: Record<string, unknown> = options?.body
    ? JSON.parse(String(options.body))
    : {};
  const pathname = url.split("?")[0];
  const uid = await requireSignedInUid();
  const now = nowISO();

  try {
    // Profile update
    if (pathname === "/api/auth/me" && method === "PATCH") {
      const ref = doc(db, "users", uid);
      const patch: Record<string, unknown> = { updated_at: now };
      if (typeof body.full_name === "string" && body.full_name.trim()) {
        patch.full_name = body.full_name.trim().slice(0, 120);
      }
      if (body.theme === "light" || body.theme === "dark" || body.theme === "system") {
        patch.theme = body.theme;
      }
      await updateDoc(ref, patch);
      return { ok: true } as T;
    }

    // Accounts
    if (pathname === "/api/accounts" && method === "POST") {
      const id = newId("acc");
      const bal = roundMoney(Number(body.balance || 0));
      const item: Account = {
        id,
        user_id: uid,
        name: String(body.name || "").trim().slice(0, 120),
        type: (body.type as Account["type"]) || "cash",
        balance: bal,
        initial_balance: bal,
        color: String(body.color || "#2563EB"),
        icon: String(body.icon || "wallet"),
        is_archived: false,
        created_at: now,
        updated_at: now,
      };
      if (!item.name) throw new Error("กรุณากรอกชื่อบัญชี");
      await setDoc(userDoc(uid, "accounts", id), item);
      return { account: item } as T;
    }

    const accMatch = pathname.match(/^\/api\/accounts\/([^/]+)$/);
    if (accMatch) {
      const id = decodeURIComponent(accMatch[1]);
      const ref = userDoc(uid, "accounts", id);
      if (method === "PATCH") {
        const snap = await getDoc(ref);
        if (!snap.exists()) throw new Error("ไม่พบบัญชีที่ต้องการแก้ไข");
        const cur = snap.data() as Account;
        await updateDoc(ref, {
          name: body.name !== undefined ? String(body.name).trim().slice(0, 120) : cur.name,
          type: body.type !== undefined ? (body.type as Account["type"]) : cur.type,
          balance: body.balance !== undefined ? roundMoney(Number(body.balance)) : cur.balance,
          color: body.color !== undefined ? String(body.color) : cur.color,
          icon: body.icon !== undefined ? String(body.icon) : cur.icon,
          updated_at: now,
        });
        return { ok: true } as T;
      }
      if (method === "DELETE") {
        await deleteDoc(ref);
        return { ok: true } as T;
      }
    }

    // Categories
    if (pathname === "/api/categories" && method === "POST") {
      const name = String(body.name || "").trim().slice(0, 100);
      const type = body.type === "income" ? "income" : "expense";
      if (!name) throw new Error("กรุณากรอกชื่อหมวดหมู่");
      const existing = await getDocs(userCol(uid, "categories"));
      if (
        existing.docs.some((d) => {
          const c = d.data() as Category;
          return c.type === type && c.name.trim().toLowerCase() === name.toLowerCase();
        })
      ) {
        throw new Error("มีหมวดหมู่นี้อยู่แล้ว");
      }
      const id = newId("cat");
      const item: Category = {
        id,
        user_id: uid,
        name,
        type,
        icon: String(body.icon || "tag"),
        color: String(body.color || "#2563EB"),
        is_default: false,
        created_at: now,
      };
      await setDoc(userDoc(uid, "categories", id), item);
      return { category: item } as T;
    }

    const catMatch = pathname.match(/^\/api\/categories\/([^/]+)$/);
    if (catMatch) {
      const id = decodeURIComponent(catMatch[1]);
      const ref = userDoc(uid, "categories", id);
      if (method === "PATCH") {
        const snap = await getDoc(ref);
        if (!snap.exists()) throw new Error("ไม่พบหมวดหมู่ที่ต้องการแก้ไข");
        const cur = snap.data() as Category;
        await updateDoc(ref, {
          name: body.name !== undefined ? String(body.name).trim().slice(0, 100) : cur.name,
          type: body.type !== undefined ? (body.type as Category["type"]) : cur.type,
          icon: body.icon !== undefined ? String(body.icon) : cur.icon,
          color: body.color !== undefined ? String(body.color) : cur.color,
        });
        return { ok: true } as T;
      }
      if (method === "DELETE") {
        await deleteDoc(ref);
        return { ok: true } as T;
      }
    }

    // Transactions
    if (pathname === "/api/transactions" && method === "POST") {
      const type = body.type as Transaction["type"];
      const title = String(body.title || "").trim().slice(0, 200);
      const amount = roundMoney(Number(body.amount));
      const transaction_date = String(body.transaction_date || getTodayISO());
      const account_id = String(body.account_id || "");
      const to_account_id = type === "transfer" ? String(body.to_account_id || "") || null : null;
      const category_id = type === "transfer" ? null : String(body.category_id || "") || null;
      const person_name = String(body.person_name || "").trim().slice(0, 120);
      const note = String(body.note || "").slice(0, 1000);
      const receipt_url = body.receipt_url ? String(body.receipt_url) : null;
      const idempotency_key = body.idempotency_key ? String(body.idempotency_key).slice(0, 120) : null;

      if (!title) throw new Error("กรุณากรอกชื่อรายการ");
      if (!Number.isFinite(amount) || amount <= 0) throw new Error("จำนวนเงินต้องมากกว่า 0");
      if (!account_id) throw new Error("กรุณาเลือกบัญชี");
      if (type === "transfer" && (!to_account_id || to_account_id === account_id)) {
        throw new Error("กรุณาเลือกบัญชีปลายทางที่ไม่ซ้ำกับบัญชีต้นทาง");
      }
      if (type !== "transfer" && !category_id) throw new Error("กรุณาเลือกหมวดหมู่");
      if (receipt_url && receipt_url.length > 750000) {
        throw new Error("ไฟล์รูปภาพใบเสร็จมีขนาดใหญ่เกินไป กรุณาเลือกรูปที่เล็กลง");
      }

      if (idempotency_key) {
        const allTx = await getDocs(userCol(uid, "transactions"));
        const dup = allTx.docs.find((d) => (d.data() as Transaction).idempotency_key === idempotency_key);
        if (dup) return { transaction: dup.data() } as T;
      }

      const id = newId("tx");
      const tx: Transaction = {
        id,
        user_id: uid,
        type,
        title,
        amount,
        transaction_date,
        category_id,
        account_id,
        to_account_id,
        person_name,
        note,
        receipt_url,
        idempotency_key,
        created_at: now,
        updated_at: now,
      };
      await setDoc(userDoc(uid, "transactions", id), tx);
      await applyTxEffect(uid, tx, 1);
      return { transaction: tx } as T;
    }

    const txMatch = pathname.match(/^\/api\/transactions\/([^/]+)$/);
    if (txMatch) {
      const id = decodeURIComponent(txMatch[1]);
      const ref = userDoc(uid, "transactions", id);
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new Error("ไม่พบรายการธุรกรรม");
      const oldTx = snap.data() as Transaction;

      if (method === "PATCH") {
        const type = (body.type as Transaction["type"]) || oldTx.type;
        const title = String(body.title ?? oldTx.title).trim().slice(0, 200);
        const amount = roundMoney(Number(body.amount ?? oldTx.amount));
        const transaction_date = String(body.transaction_date ?? oldTx.transaction_date);
        const account_id = String(body.account_id ?? oldTx.account_id);
        const to_account_id =
          type === "transfer" ? String(body.to_account_id ?? oldTx.to_account_id ?? "") || null : null;
        const category_id =
          type === "transfer" ? null : String(body.category_id ?? oldTx.category_id ?? "") || null;
        const person_name = String(body.person_name ?? oldTx.person_name).trim().slice(0, 120);
        const note = String(body.note ?? oldTx.note).slice(0, 1000);
        const receipt_url =
          body.receipt_url !== undefined ? (body.receipt_url ? String(body.receipt_url) : null) : oldTx.receipt_url;

        if (!title || !Number.isFinite(amount) || amount <= 0) {
          throw new Error("กรุณากรอกข้อมูลรายการให้ครบถ้วน");
        }
        if (receipt_url && receipt_url.length > 750000) {
          throw new Error("ไฟล์รูปภาพใบเสร็จมีขนาดใหญ่เกินไป");
        }

        const updated: Transaction = {
          ...oldTx,
          type,
          title,
          amount,
          transaction_date,
          category_id,
          account_id,
          to_account_id,
          person_name,
          note,
          receipt_url,
          updated_at: now,
        };
        await applyTxEffect(uid, oldTx, -1);
        await setDoc(ref, updated);
        await applyTxEffect(uid, updated, 1);
        return { transaction: updated } as T;
      }

      if (method === "DELETE") {
        await applyTxEffect(uid, oldTx, -1);
        await deleteDoc(ref);
        return { ok: true } as T;
      }
    }

    // Budgets
    if (pathname === "/api/budgets" && method === "POST") {
      const month = String(body.month || getTodayISO().slice(0, 7));
      const category_id = body.category_id ? String(body.category_id) : null;
      const amount = roundMoney(Number(body.amount));
      const alert_threshold = Math.min(100, Math.max(50, Math.round(Number(body.alert_threshold ?? 80))));
      if (!Number.isFinite(amount) || amount <= 0) throw new Error("จำนวนเงินงบประมาณต้องมากกว่า 0");

      const existing = await getDocs(userCol(uid, "budgets"));
      const hit = existing.docs.find((d) => {
        const b = d.data() as Budget;
        return b.month === month && (b.category_id || null) === category_id;
      });
      if (hit) {
        const cur = hit.data() as Budget;
        const updated: Budget = { ...cur, amount, alert_threshold, updated_at: now };
        await setDoc(userDoc(uid, "budgets", cur.id), updated);
        return { budget: updated } as T;
      }
      const id = newId("bdg");
      const item: Budget = {
        id,
        user_id: uid,
        category_id,
        month,
        amount,
        alert_threshold,
        created_at: now,
        updated_at: now,
      };
      await setDoc(userDoc(uid, "budgets", id), item);
      return { budget: item } as T;
    }

    const budgetMatch = pathname.match(/^\/api\/budgets\/([^/]+)$/);
    if (budgetMatch && method === "DELETE") {
      await deleteDoc(userDoc(uid, "budgets", decodeURIComponent(budgetMatch[1])));
      return { ok: true } as T;
    }

    // Savings Goals
    if (pathname === "/api/savings/goals" && method === "POST") {
      const id = newId("goal");
      const item: SavingsGoal = {
        id,
        user_id: uid,
        name: String(body.name || "").trim().slice(0, 120),
        target_amount: roundMoney(Number(body.target_amount)),
        current_amount: 0,
        target_date: body.target_date ? String(body.target_date) : null,
        linked_account_id: body.linked_account_id ? String(body.linked_account_id) : null,
        icon: String(body.icon || "piggy-bank"),
        color: String(body.color || "#059669"),
        status: "active",
        created_at: now,
        updated_at: now,
      };
      if (!item.name || item.target_amount <= 0) throw new Error("กรุณากรอกเป้าหมายการออมให้ครบถ้วน");
      await setDoc(userDoc(uid, "savings_goals", id), item);
      return { goal: item } as T;
    }

    const goalMatch = pathname.match(/^\/api\/savings\/goals\/([^/]+)$/);
    if (goalMatch) {
      const id = decodeURIComponent(goalMatch[1]);
      const ref = userDoc(uid, "savings_goals", id);
      if (method === "PATCH") {
        const snap = await getDoc(ref);
        if (!snap.exists()) throw new Error("ไม่พบเป้าหมายการออม");
        const cur = snap.data() as SavingsGoal;
        const target_amount =
          body.target_amount !== undefined ? roundMoney(Number(body.target_amount)) : cur.target_amount;
        await updateDoc(ref, {
          name: body.name !== undefined ? String(body.name).trim().slice(0, 120) : cur.name,
          target_amount,
          target_date:
            body.target_date !== undefined ? (body.target_date ? String(body.target_date) : null) : cur.target_date,
          linked_account_id:
            body.linked_account_id !== undefined
              ? body.linked_account_id
                ? String(body.linked_account_id)
                : null
              : cur.linked_account_id,
          color: body.color !== undefined ? String(body.color) : cur.color,
          status: cur.current_amount >= target_amount ? "completed" : "active",
          updated_at: now,
        });
        return { ok: true } as T;
      }
      if (method === "DELETE") {
        const stxs = await getDocs(userCol(uid, "savings_transactions"));
        const batch = writeBatch(db);
        batch.delete(ref);
        for (const d of stxs.docs) {
          if ((d.data() as SavingsTransaction).goal_id === id) batch.delete(d.ref);
        }
        await batch.commit();
        return { ok: true } as T;
      }
    }

    // Savings Transactions
    if (pathname === "/api/savings/transactions" && method === "POST") {
      const goal_id = String(body.goal_id || "");
      const account_id = body.account_id ? String(body.account_id) : null;
      const amount = roundMoney(Number(body.amount));
      const type = body.type === "withdraw" ? "withdraw" : "deposit";
      const transaction_date = String(body.transaction_date || getTodayISO());
      const note = String(body.note || "").slice(0, 500);

      const goalRef = userDoc(uid, "savings_goals", goal_id);
      const goalSnap = await getDoc(goalRef);
      if (!goalSnap.exists()) throw new Error("ไม่พบเป้าหมายการออม");
      const goal = goalSnap.data() as SavingsGoal;
      const nextCurrent = Math.max(
        0,
        roundMoney(goal.current_amount + (type === "deposit" ? amount : -amount))
      );

      const id = newId("stx");
      const stx: SavingsTransaction = {
        id,
        user_id: uid,
        goal_id,
        account_id,
        amount,
        type,
        transaction_date,
        note,
        created_at: now,
      };
      await setDoc(userDoc(uid, "savings_transactions", id), stx);
      await updateDoc(goalRef, {
        current_amount: nextCurrent,
        status: nextCurrent >= goal.target_amount ? "completed" : "active",
        updated_at: now,
      });
      if (account_id) {
        await applyAccountDelta(uid, account_id, type === "deposit" ? -amount : amount);
      }
      return { transaction: stx } as T;
    }

    const stxMatch = pathname.match(/^\/api\/savings\/transactions\/([^/]+)$/);
    if (stxMatch && method === "DELETE") {
      const id = decodeURIComponent(stxMatch[1]);
      const ref = userDoc(uid, "savings_transactions", id);
      const snap = await getDoc(ref);
      if (!snap.exists()) return { ok: true } as T;
      const stx = snap.data() as SavingsTransaction;
      const goalRef = userDoc(uid, "savings_goals", stx.goal_id);
      const goalSnap = await getDoc(goalRef);
      if (goalSnap.exists()) {
        const goal = goalSnap.data() as SavingsGoal;
        const nextCurrent = Math.max(
          0,
          roundMoney(goal.current_amount + (stx.type === "deposit" ? -stx.amount : stx.amount))
        );
        await updateDoc(goalRef, {
          current_amount: nextCurrent,
          status: nextCurrent >= goal.target_amount ? "completed" : "active",
          updated_at: now,
        });
      }
      if (stx.account_id) {
        await applyAccountDelta(
          uid,
          stx.account_id,
          stx.type === "deposit" ? stx.amount : -stx.amount
        );
      }
      await deleteDoc(ref);
      return { ok: true } as T;
    }

    // Title Presets
    if (pathname === "/api/presets" && method === "POST") {
      const type = (body.type as TitlePreset["type"]) || "expense";
      const title = String(body.title || "").trim().slice(0, 200);
      if (!title) throw new Error("กรุณากรอกชื่อรายการล่วงหน้า");
      const default_amount =
        body.default_amount !== null && body.default_amount !== undefined && Number(body.default_amount) > 0
          ? roundMoney(Number(body.default_amount))
          : null;
      const category_id = type === "transfer" ? null : body.category_id ? String(body.category_id) : null;
      const person_name = String(body.person_name || "").trim().slice(0, 120);

      const existing = await getDocs(userCol(uid, "title_presets"));
      const hit = existing.docs.find((d) => {
        const p = d.data() as TitlePreset;
        return p.type === type && p.title.trim().toLowerCase() === title.toLowerCase();
      });
      if (hit) {
        const cur = hit.data() as TitlePreset;
        const updated: TitlePreset = { ...cur, title, default_amount, category_id, person_name };
        await setDoc(userDoc(uid, "title_presets", cur.id), updated);
        return { preset: updated } as T;
      }
      const id = newId("tp");
      const item: TitlePreset = {
        id,
        user_id: uid,
        type,
        title,
        default_amount,
        category_id,
        person_name,
        created_at: now,
      };
      await setDoc(userDoc(uid, "title_presets", id), item);
      return { preset: item } as T;
    }

    const presetMatch = pathname.match(/^\/api\/presets\/([^/]+)$/);
    if (presetMatch && method === "DELETE") {
      await deleteDoc(userDoc(uid, "title_presets", decodeURIComponent(presetMatch[1])));
      return { ok: true } as T;
    }

    // Debts
    if (pathname === "/api/debts" && method === "POST") {
      const id = newId("debt");
      const item: Debt = {
        id,
        user_id: uid,
        name: String(body.name || "").trim().slice(0, 160),
        type: (body.type as Debt["type"]) || "credit_card",
        creditor: String(body.creditor || "").trim().slice(0, 120),
        total_amount: roundMoney(Number(body.total_amount)),
        paid_amount: Math.max(0, roundMoney(Number(body.paid_amount ?? 0))),
        due_date: body.due_date ? String(body.due_date) : null,
        interest_rate:
          body.interest_rate !== null && body.interest_rate !== undefined && body.interest_rate !== ""
            ? Number(body.interest_rate)
            : null,
        note: String(body.note || "").slice(0, 1000),
        created_at: now,
        updated_at: now,
      };
      if (!item.name || item.total_amount <= 0) throw new Error("กรุณากรอกข้อมูลหนี้สินให้ครบถ้วน");
      await setDoc(userDoc(uid, "debts", id), item);
      return { debt: item } as T;
    }

    // Debt Payments (check before /api/debts/:id)
    if (pathname === "/api/debts/payments" && method === "POST") {
      const debt_id = String(body.debt_id || "");
      const account_id = body.account_id ? String(body.account_id) : null;
      const amount = roundMoney(Number(body.amount));
      const payment_date = String(body.payment_date || getTodayISO());
      const note = String(body.note || "").slice(0, 500);

      const debtRef = userDoc(uid, "debts", debt_id);
      const debtSnap = await getDoc(debtRef);
      if (!debtSnap.exists()) throw new Error("ไม่พบรายการหนี้สิน");
      const debt = debtSnap.data() as Debt;

      const id = newId("dp");
      const payment: DebtPayment = {
        id,
        user_id: uid,
        debt_id,
        account_id,
        amount,
        payment_date,
        note,
        created_at: now,
      };
      await setDoc(userDoc(uid, "debt_payments", id), payment);
      await updateDoc(debtRef, {
        paid_amount: roundMoney(debt.paid_amount + amount),
        updated_at: now,
      });
      if (account_id) {
        await applyAccountDelta(uid, account_id, -amount);
      }
      return { payment } as T;
    }

    const dpMatch = pathname.match(/^\/api\/debts\/payments\/([^/]+)$/);
    if (dpMatch && method === "DELETE") {
      const id = decodeURIComponent(dpMatch[1]);
      const ref = userDoc(uid, "debt_payments", id);
      const snap = await getDoc(ref);
      if (!snap.exists()) return { ok: true } as T;
      const payment = snap.data() as DebtPayment;
      const debtRef = userDoc(uid, "debts", payment.debt_id);
      const debtSnap = await getDoc(debtRef);
      if (debtSnap.exists()) {
        const debt = debtSnap.data() as Debt;
        await updateDoc(debtRef, {
          paid_amount: Math.max(0, roundMoney(debt.paid_amount - payment.amount)),
          updated_at: now,
        });
      }
      if (payment.account_id) {
        await applyAccountDelta(uid, payment.account_id, payment.amount);
      }
      await deleteDoc(ref);
      return { ok: true } as T;
    }

    const debtMatch = pathname.match(/^\/api\/debts\/([^/]+)$/);
    if (debtMatch) {
      const id = decodeURIComponent(debtMatch[1]);
      const ref = userDoc(uid, "debts", id);
      if (method === "PATCH") {
        const snap = await getDoc(ref);
        if (!snap.exists()) throw new Error("ไม่พบรายการหนี้สิน");
        const cur = snap.data() as Debt;
        await updateDoc(ref, {
          name: body.name !== undefined ? String(body.name).trim().slice(0, 160) : cur.name,
          type: body.type !== undefined ? (body.type as Debt["type"]) : cur.type,
          creditor: body.creditor !== undefined ? String(body.creditor).trim().slice(0, 120) : cur.creditor,
          total_amount:
            body.total_amount !== undefined ? roundMoney(Number(body.total_amount)) : cur.total_amount,
          paid_amount:
            body.paid_amount !== undefined
              ? Math.max(0, roundMoney(Number(body.paid_amount)))
              : cur.paid_amount,
          due_date:
            body.due_date !== undefined ? (body.due_date ? String(body.due_date) : null) : cur.due_date,
          interest_rate:
            body.interest_rate !== undefined
              ? body.interest_rate !== null && body.interest_rate !== ""
                ? Number(body.interest_rate)
                : null
              : cur.interest_rate,
          note: body.note !== undefined ? String(body.note).slice(0, 1000) : cur.note,
          updated_at: now,
        });
        return { ok: true } as T;
      }
      if (method === "DELETE") {
        const payments = await getDocs(userCol(uid, "debt_payments"));
        const batch = writeBatch(db);
        batch.delete(ref);
        for (const d of payments.docs) {
          if ((d.data() as DebtPayment).debt_id === id) batch.delete(d.ref);
        }
        await batch.commit();
        return { ok: true } as T;
      }
    }

    // Monthly Bills — special actions first
    if (pathname === "/api/bills/import-presets" && method === "POST") {
      const month = String(body.month || getTodayISO().slice(0, 7));
      const [billsSnap, presetsSnap] = await Promise.all([
        getDocs(userCol(uid, "monthly_bills")),
        getDocs(userCol(uid, "bill_presets")),
      ]);
      const existingTitles = new Set(
        billsSnap.docs
          .map((d) => d.data() as MonthlyBill)
          .filter((b) => b.month === month)
          .map((b) => normalizeBillTitle(b.title))
      );
      const batch = writeBatch(db);
      let count = 0;
      for (const d of presetsSnap.docs) {
        const p = d.data() as BillPreset;
        if (!p.default_amount || p.default_amount <= 0) continue;
        if (existingTitles.has(normalizeBillTitle(p.title))) continue;
        const id = newId("bill");
        const item: MonthlyBill = {
          id,
          user_id: uid,
          month,
          title: p.title,
          amount: roundMoney(p.default_amount),
          due_day: p.due_day,
          due_date: p.due_day ? getDueDateISO(month, p.due_day) : null,
          category_id: null,
          person_name: p.person_name || "",
          is_recurring: true,
          is_paid: false,
          paid_amount: null,
          paid_date: null,
          paid_account_id: null,
          paid_transaction_id: null,
          note: p.note || "",
          created_at: now,
          updated_at: now,
        };
        batch.set(userDoc(uid, "monthly_bills", id), item);
        existingTitles.add(normalizeBillTitle(p.title));
        count += 1;
      }
      if (count > 0) await batch.commit();
      return { count } as T;
    }

    if (pathname === "/api/bills/copy-recurring" && method === "POST") {
      const month = String(body.month || getTodayISO().slice(0, 7));
      const prevMonth = shiftMonthStr(month, -1);
      const billsSnap = await getDocs(userCol(uid, "monthly_bills"));
      const allBills = billsSnap.docs.map((d) => d.data() as MonthlyBill);
      const existingTitles = new Set(
        allBills.filter((b) => b.month === month).map((b) => normalizeBillTitle(b.title))
      );
      const prevRecurring = allBills.filter((b) => b.month === prevMonth && b.is_recurring);
      const batch = writeBatch(db);
      let count = 0;
      for (const b of prevRecurring) {
        if (existingTitles.has(normalizeBillTitle(b.title))) continue;
        const day = extractDueDay(b.due_date) ?? b.due_day;
        const id = newId("bill");
        const item: MonthlyBill = {
          id,
          user_id: uid,
          month,
          title: b.title,
          amount: roundMoney(b.amount),
          due_day: day,
          due_date: day ? getDueDateISO(month, day) : null,
          category_id: null,
          person_name: b.person_name || "",
          is_recurring: true,
          is_paid: false,
          paid_amount: null,
          paid_date: null,
          paid_account_id: null,
          paid_transaction_id: null,
          note: b.note || "",
          created_at: now,
          updated_at: now,
        };
        batch.set(userDoc(uid, "monthly_bills", id), item);
        existingTitles.add(normalizeBillTitle(b.title));
        count += 1;
      }
      if (count > 0) await batch.commit();
      return { count } as T;
    }

    if (pathname === "/api/bills" && method === "POST") {
      const month = String(body.month || getTodayISO().slice(0, 7));
      const title = String(body.title || "").trim().slice(0, 200);
      const amount = roundMoney(Number(body.amount));
      const due_date = body.due_date ? String(body.due_date) : null;
      const due_day = extractDueDay(due_date) ?? (body.due_day ? Number(body.due_day) : null);
      const person_name = String(body.person_name || "").trim().slice(0, 120);
      const is_recurring = body.is_recurring !== undefined ? Boolean(body.is_recurring) : true;
      const save_preset = body.save_preset !== undefined ? Boolean(body.save_preset) : is_recurring;
      const note = String(body.note || "").slice(0, 500);
      if (!title || !Number.isFinite(amount) || amount <= 0) {
        throw new Error("กรุณากรอกชื่อรายการและจำนวนเงินที่ต้องจ่าย");
      }
      const id = newId("bill");
      const item: MonthlyBill = {
        id,
        user_id: uid,
        month,
        title,
        amount,
        due_day,
        due_date,
        category_id: null,
        person_name,
        is_recurring,
        is_paid: false,
        paid_amount: null,
        paid_date: null,
        paid_account_id: null,
        paid_transaction_id: null,
        note,
        created_at: now,
        updated_at: now,
      };
      await setDoc(userDoc(uid, "monthly_bills", id), item);
      if (save_preset) {
        await upsertBillPresetDoc(uid, {
          title,
          default_amount: amount,
          due_day,
          person_name,
          note,
        });
      }
      return { bill: item } as T;
    }

    const billMatch = pathname.match(/^\/api\/bills\/([^/]+)$/);
    if (billMatch) {
      const id = decodeURIComponent(billMatch[1]);
      const ref = userDoc(uid, "monthly_bills", id);
      if (method === "PATCH") {
        const snap = await getDoc(ref);
        if (!snap.exists()) throw new Error("ไม่พบรายการที่ต้องจ่าย");
        const cur = snap.data() as MonthlyBill;

        if (body.action === "pay" || body.action === "unpay" || body.action === "toggle") {
          const nextPaid =
            body.action === "toggle" ? !cur.is_paid : body.action === "pay";
          await updateDoc(ref, {
            is_paid: nextPaid,
            paid_amount: nextPaid ? cur.amount : null,
            paid_date: nextPaid ? String(body.paid_date || getTodayISO()) : null,
            updated_at: now,
          });
          return { ok: true } as T;
        }

        const title = body.title !== undefined ? String(body.title).trim().slice(0, 200) : cur.title;
        const amount = body.amount !== undefined ? roundMoney(Number(body.amount)) : cur.amount;
        const due_date =
          body.due_date !== undefined ? (body.due_date ? String(body.due_date) : null) : cur.due_date;
        const due_day =
          body.due_date !== undefined
            ? extractDueDay(due_date)
            : body.due_day !== undefined
            ? (body.due_day ? Number(body.due_day) : null)
            : cur.due_day;
        const person_name =
          body.person_name !== undefined ? String(body.person_name).trim().slice(0, 120) : cur.person_name;
        const is_recurring =
          body.is_recurring !== undefined ? Boolean(body.is_recurring) : cur.is_recurring;
        const note = body.note !== undefined ? String(body.note).slice(0, 500) : cur.note;

        await updateDoc(ref, {
          title,
          amount,
          due_day,
          due_date,
          person_name,
          is_recurring,
          note,
          updated_at: now,
        });
        if (body.save_preset) {
          await upsertBillPresetDoc(uid, {
            title,
            default_amount: amount,
            due_day,
            person_name,
            note,
          });
        }
        return { ok: true } as T;
      }
      if (method === "DELETE") {
        await deleteDoc(ref);
        return { ok: true } as T;
      }
    }

    // Bill Presets
    if (pathname === "/api/bill-presets" && method === "POST") {
      const title = String(body.title || "").trim().slice(0, 200);
      if (!title) throw new Error("กรุณากรอกชื่อรายการ");
      const default_amount =
        body.default_amount !== null && body.default_amount !== undefined && Number(body.default_amount) > 0
          ? roundMoney(Number(body.default_amount))
          : null;
      const due_day = body.due_day ? Number(body.due_day) : null;
      const person_name = String(body.person_name || "").trim().slice(0, 120);
      const note = String(body.note || "").slice(0, 500);
      const preset = await upsertBillPresetDoc(uid, {
        title,
        default_amount,
        due_day,
        person_name,
        note,
      });
      return { preset } as T;
    }

    const bpMatch = pathname.match(/^\/api\/bill-presets\/([^/]+)$/);
    if (bpMatch && method === "DELETE") {
      await deleteDoc(userDoc(uid, "bill_presets", decodeURIComponent(bpMatch[1])));
      return { ok: true } as T;
    }

    throw new Error(`ไม่รองรับคำสั่ง ${method} ${pathname}`);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("{")) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("Missing or insufficient permissions") || msg.includes("permission-denied")) {
      handleFirestoreError(err, OperationType.WRITE, pathname);
    }
    throw err;
  }
}

export async function restoreJsonBackupToFirestore(payload: BackupPayload): Promise<number> {
  const uid = await requireSignedInUid();
  const now = nowISO();
  const ops: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];

  for (const a of payload.accounts || []) {
    const id = String(a.id || newId("acc")).slice(0, 100);
    ops.push({
      col: "accounts",
      id,
      data: {
        id,
        user_id: uid,
        name: String(a.name || "บัญชี").slice(0, 120),
        type: ["cash", "bank", "ewallet", "savings"].includes(a.type) ? a.type : "cash",
        balance: roundMoney(Number(a.balance || 0)),
        initial_balance: roundMoney(Number(a.initial_balance ?? a.balance ?? 0)),
        color: String(a.color || "#2563EB").slice(0, 30),
        icon: String(a.icon || "wallet").slice(0, 40),
        is_archived: Boolean(a.is_archived),
        created_at: String(a.created_at || now).slice(0, 40),
        updated_at: now,
      },
    });
  }

  for (const c of payload.categories || []) {
    const id = String(c.id || newId("cat")).slice(0, 100);
    ops.push({
      col: "categories",
      id,
      data: {
        id,
        user_id: uid,
        name: String(c.name || "อื่น ๆ").slice(0, 100),
        type: c.type === "income" ? "income" : "expense",
        icon: String(c.icon || "tag").slice(0, 40),
        color: String(c.color || "#2563EB").slice(0, 30),
        is_default: Boolean(c.is_default),
        created_at: String(c.created_at || now).slice(0, 40),
      },
    });
  }

  for (const t of payload.transactions || []) {
    const id = String(t.id || newId("tx")).slice(0, 100);
    const amt = roundMoney(Number(t.amount || 0));
    if (amt <= 0) continue;
    const rawReceipt = t.receipt_url ? String(t.receipt_url) : null;
    ops.push({
      col: "transactions",
      id,
      data: {
        id,
        user_id: uid,
        type: ["income", "expense", "transfer"].includes(t.type) ? t.type : "expense",
        title: String(t.title || "รายการ").slice(0, 200),
        amount: amt,
        transaction_date: String(t.transaction_date || getTodayISO()).slice(0, 20),
        category_id: t.category_id ? String(t.category_id).slice(0, 100) : null,
        account_id: String(t.account_id || "").slice(0, 100),
        to_account_id: t.to_account_id ? String(t.to_account_id).slice(0, 100) : null,
        person_name: String(t.person_name || "").slice(0, 120),
        note: String(t.note || "").slice(0, 1000),
        receipt_url: rawReceipt && rawReceipt.length <= 750000 ? rawReceipt : null,
        idempotency_key: t.idempotency_key ? String(t.idempotency_key).slice(0, 120) : null,
        created_at: String(t.created_at || now).slice(0, 40),
        updated_at: now,
      },
    });
  }

  for (const b of payload.budgets || []) {
    const id = String(b.id || newId("bdg")).slice(0, 100);
    const amt = roundMoney(Number(b.amount || 0));
    if (amt <= 0) continue;
    ops.push({
      col: "budgets",
      id,
      data: {
        id,
        user_id: uid,
        category_id: b.category_id ? String(b.category_id).slice(0, 100) : null,
        month: String(b.month || getTodayISO().slice(0, 7)).slice(0, 10),
        amount: amt,
        alert_threshold: Math.min(100, Math.max(1, Number(b.alert_threshold || 80))),
        created_at: String(b.created_at || now).slice(0, 40),
        updated_at: now,
      },
    });
  }

  for (const g of payload.savings_goals || []) {
    const id = String(g.id || newId("goal")).slice(0, 100);
    const target = roundMoney(Number(g.target_amount || 0));
    if (target <= 0) continue;
    ops.push({
      col: "savings_goals",
      id,
      data: {
        id,
        user_id: uid,
        name: String(g.name || "เป้าหมาย").slice(0, 120),
        target_amount: target,
        current_amount: Math.max(0, roundMoney(Number(g.current_amount || 0))),
        target_date: g.target_date ? String(g.target_date).slice(0, 20) : null,
        linked_account_id: g.linked_account_id ? String(g.linked_account_id).slice(0, 100) : null,
        icon: String(g.icon || "piggy-bank").slice(0, 40),
        color: String(g.color || "#059669").slice(0, 30),
        status: ["active", "completed", "paused"].includes(g.status) ? g.status : "active",
        created_at: String(g.created_at || now).slice(0, 40),
        updated_at: now,
      },
    });
  }

  for (const st of payload.savings_transactions || []) {
    const id = String(st.id || newId("stx")).slice(0, 100);
    const amt = roundMoney(Number(st.amount || 0));
    if (amt <= 0) continue;
    ops.push({
      col: "savings_transactions",
      id,
      data: {
        id,
        user_id: uid,
        goal_id: String(st.goal_id || "").slice(0, 100),
        account_id: st.account_id ? String(st.account_id).slice(0, 100) : null,
        amount: amt,
        type: st.type === "withdraw" ? "withdraw" : "deposit",
        transaction_date: String(st.transaction_date || getTodayISO()).slice(0, 20),
        note: String(st.note || "").slice(0, 500),
        created_at: String(st.created_at || now).slice(0, 40),
      },
    });
  }

  for (const tp of payload.title_presets || []) {
    const id = String(tp.id || newId("tp")).slice(0, 100);
    ops.push({
      col: "title_presets",
      id,
      data: {
        id,
        user_id: uid,
        type: ["income", "expense", "transfer"].includes(tp.type) ? tp.type : "expense",
        title: String(tp.title || "รายการ").slice(0, 200),
        default_amount: tp.default_amount ? roundMoney(Number(tp.default_amount)) : null,
        category_id: tp.category_id ? String(tp.category_id).slice(0, 100) : null,
        person_name: String(tp.person_name || "").slice(0, 120),
        created_at: String(tp.created_at || now).slice(0, 40),
      },
    });
  }

  for (const d of payload.debts || []) {
    const id = String(d.id || newId("debt")).slice(0, 100);
    const total = roundMoney(Number(d.total_amount || 0));
    if (total <= 0) continue;
    ops.push({
      col: "debts",
      id,
      data: {
        id,
        user_id: uid,
        name: String(d.name || "หนี้สิน").slice(0, 160),
        type: ["credit_card", "installment", "loan", "personal", "other"].includes(d.type)
          ? d.type
          : "other",
        creditor: String(d.creditor || "").slice(0, 120),
        total_amount: total,
        paid_amount: Math.max(0, roundMoney(Number(d.paid_amount || 0))),
        due_date: d.due_date ? String(d.due_date).slice(0, 20) : null,
        interest_rate:
          d.interest_rate !== null && d.interest_rate !== undefined ? Number(d.interest_rate) : null,
        note: String(d.note || "").slice(0, 1000),
        created_at: String(d.created_at || now).slice(0, 40),
        updated_at: now,
      },
    });
  }

  for (const dp of payload.debt_payments || []) {
    const id = String(dp.id || newId("dp")).slice(0, 100);
    const amt = roundMoney(Number(dp.amount || 0));
    if (amt <= 0) continue;
    ops.push({
      col: "debt_payments",
      id,
      data: {
        id,
        user_id: uid,
        debt_id: String(dp.debt_id || "").slice(0, 100),
        account_id: dp.account_id ? String(dp.account_id).slice(0, 100) : null,
        amount: amt,
        payment_date: String(dp.payment_date || getTodayISO()).slice(0, 20),
        note: String(dp.note || "").slice(0, 500),
        created_at: String(dp.created_at || now).slice(0, 40),
      },
    });
  }

  for (const mb of payload.monthly_bills || []) {
    const id = String(mb.id || newId("bill")).slice(0, 100);
    const amt = roundMoney(Number(mb.amount || 0));
    if (amt <= 0) continue;
    ops.push({
      col: "monthly_bills",
      id,
      data: {
        id,
        user_id: uid,
        month: String(mb.month || getTodayISO().slice(0, 7)).slice(0, 10),
        title: String(mb.title || "รายการ").slice(0, 200),
        amount: amt,
        due_day: mb.due_day ? Number(mb.due_day) : null,
        due_date: mb.due_date ? String(mb.due_date).slice(0, 20) : null,
        category_id: mb.category_id ? String(mb.category_id).slice(0, 100) : null,
        person_name: String(mb.person_name || "").slice(0, 120),
        is_recurring: Boolean(mb.is_recurring),
        is_paid: Boolean(mb.is_paid),
        paid_amount: mb.paid_amount ? roundMoney(Number(mb.paid_amount)) : null,
        paid_date: mb.paid_date ? String(mb.paid_date).slice(0, 20) : null,
        paid_account_id: mb.paid_account_id ? String(mb.paid_account_id).slice(0, 100) : null,
        paid_transaction_id: mb.paid_transaction_id ? String(mb.paid_transaction_id).slice(0, 100) : null,
        note: String(mb.note || "").slice(0, 500),
        created_at: String(mb.created_at || now).slice(0, 40),
        updated_at: now,
      },
    });
  }

  for (const bp of payload.bill_presets || []) {
    const id = String(bp.id || newId("bp")).slice(0, 100);
    ops.push({
      col: "bill_presets",
      id,
      data: {
        id,
        user_id: uid,
        title: String(bp.title || "รายการ").slice(0, 200),
        default_amount: bp.default_amount ? roundMoney(Number(bp.default_amount)) : null,
        due_day: bp.due_day ? Number(bp.due_day) : null,
        person_name: String(bp.person_name || "").slice(0, 120),
        note: String(bp.note || "").slice(0, 500),
        created_at: String(bp.created_at || now).slice(0, 40),
      },
    });
  }

  // Commit in chunks of 400 writes per Firestore batch limit (500)
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + 400)) {
      batch.set(userDoc(uid, op.col, op.id), op.data);
    }
    await batch.commit();
  }

  return ops.length;
}
