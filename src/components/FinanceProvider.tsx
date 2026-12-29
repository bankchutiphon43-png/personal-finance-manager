"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import type {
  Account,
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

interface ToastMessage {
  id: string;
  type: "success" | "error" | "info";
  text: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface FinanceContextValue {
  user: UserProfile | null;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  savingsTransactions: SavingsTransaction[];
  titlePresets: TitlePreset[];
  debts: Debt[];
  debtPayments: DebtPayment[];
  monthlyBills: MonthlyBill[];
  billPresets: BillPreset[];
  loading: boolean;
  error: string | null;
  theme: ThemePreference;
  resolvedDark: boolean;
  canInstallPwa: boolean;
  installPwa: () => Promise<void>;
  setTheme: (theme: ThemePreference) => Promise<void>;
  refresh: (silent?: boolean) => Promise<void>;
  notify: (text: string, type?: ToastMessage["type"]) => void;
  logout: () => Promise<void>;
  accountMap: Map<string, Account>;
  categoryMap: Map<string, Category>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export async function apiRequest<T = unknown>(
  url: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || "เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์");
  }
  return data as T;
}

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const [user, setUser] = useState<UserProfile | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [savingsTransactions, setSavingsTransactions] = useState<SavingsTransaction[]>([]);
  const [titlePresets, setTitlePresets] = useState<TitlePreset[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [debtPayments, setDebtPayments] = useState<DebtPayment[]>([]);
  const [monthlyBills, setMonthlyBills] = useState<MonthlyBill[]>([]);
  const [billPresets, setBillPresets] = useState<BillPreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [theme, setThemeState] = useState<ThemePreference>("system");
  const [resolvedDark, setResolvedDark] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const notify = useCallback((text: string, type: ToastMessage["type"] = "success") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  // Register PWA service worker and capture install prompt
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const storedTheme = window.localStorage.getItem("pfm_theme") as ThemePreference | null;
    if (storedTheme === "light" || storedTheme === "dark" || storedTheme === "system") {
      setThemeState(storedTheme);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  // Apply Dark Mode class to <html>
  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && media.matches);
      document.documentElement.classList.toggle("dark", dark);
      setResolvedDark(dark);
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  const setTheme = useCallback(
    async (next: ThemePreference) => {
      setThemeState(next);
      if (typeof window !== "undefined") {
        window.localStorage.setItem("pfm_theme", next);
      }
      if (user) {
        try {
          await apiRequest("/api/auth/me", {
            method: "PATCH",
            body: JSON.stringify({ theme: next }),
          });
        } catch {
          // non-fatal theme sync error
        }
      }
    },
    [user]
  );

  const installPwa = useCallback(async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      notify("ติดตั้งแอปลงหน้าจอเรียบร้อยแล้ว");
    }
    setDeferredPrompt(null);
  }, [deferredPrompt, notify]);

  const refresh = useCallback(
    async (silent = false) => {
      if (pathname === "/auth" || pathname === "/admin") {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/bootstrap", { cache: "no-store" });
        if (res.status === 401) {
          setUser(null);
          router.replace("/auth");
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "ไม่สามารถโหลดข้อมูลได้");
        }
        setUser(data.user);
        setAccounts(data.accounts ?? []);
        setCategories(data.categories ?? []);
        setTransactions(data.transactions ?? []);
        setBudgets(data.budgets ?? []);
        setSavingsGoals(data.savings_goals ?? []);
        setSavingsTransactions(data.savings_transactions ?? []);
        setTitlePresets(data.title_presets ?? []);
        setDebts(data.debts ?? []);
        setDebtPayments(data.debt_payments ?? []);
        setMonthlyBills(data.monthly_bills ?? []);
        setBillPresets(data.bill_presets ?? []);
        if (data.user?.theme) {
          setThemeState(data.user.theme);
          if (typeof window !== "undefined") {
            window.localStorage.setItem("pfm_theme", data.user.theme);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการโหลดข้อมูล");
      } finally {
        setLoading(false);
      }
    },
    [pathname, router]
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      setAccounts([]);
      setCategories([]);
      setTransactions([]);
      setBudgets([]);
      setSavingsGoals([]);
      setSavingsTransactions([]);
      setTitlePresets([]);
      setDebts([]);
      setDebtPayments([]);
      setMonthlyBills([]);
      setBillPresets([]);
      router.replace("/auth");
      notify("ออกจากระบบเรียบร้อยแล้ว", "info");
    }
  }, [notify, router]);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const value = useMemo<FinanceContextValue>(
    () => ({
      user,
      accounts,
      categories,
      transactions,
      budgets,
      savingsGoals,
      savingsTransactions,
      titlePresets,
      debts,
      debtPayments,
      monthlyBills,
      billPresets,
      loading,
      error,
      theme,
      resolvedDark,
      canInstallPwa: Boolean(deferredPrompt),
      installPwa,
      setTheme,
      refresh,
      notify,
      logout,
      accountMap,
      categoryMap,
    }),
    [
      user,
      accounts,
      categories,
      transactions,
      budgets,
      savingsGoals,
      savingsTransactions,
      titlePresets,
      debts,
      debtPayments,
      monthlyBills,
      billPresets,
      loading,
      error,
      theme,
      resolvedDark,
      deferredPrompt,
      installPwa,
      setTheme,
      refresh,
      notify,
      logout,
      accountMap,
      categoryMap,
    ]
  );

  return (
    <FinanceContext.Provider value={value}>
      {children}
      {/* Toast Notifications */}
      <div
        aria-live="polite"
        className="no-print fixed top-4 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 pointer-events-none sm:w-80"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-2xl px-4 py-3 text-sm font-medium shadow-lg border backdrop-blur-md transition-all ${
              t.type === "error"
                ? "bg-rose-600/95 text-white border-rose-500"
                : t.type === "info"
                ? "bg-slate-900/95 text-white border-slate-700 dark:bg-slate-800"
                : "bg-emerald-600/95 text-white border-emerald-500"
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </FinanceContext.Provider>
  );
}

export function useFinance() {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error("useFinance must be used inside FinanceProvider");
  return ctx;
}
