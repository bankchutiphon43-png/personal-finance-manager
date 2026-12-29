"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  auth,
  getStandaloneSignInUrl,
  isEmbeddedPreview,
  signInWithGoogle,
  signOutFirebase,
} from "@/lib/firebase/client";
import {
  ensureUserBootstrap,
  firebaseApiRequest,
  restoreJsonBackupToFirestore,
  subscribeUserFinanceData,
} from "@/lib/firebase/store";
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
  signInNeedsBrowser: boolean;
  standaloneSignInUrl: string;
  signingIn: boolean;
  installPwa: () => Promise<void>;
  setTheme: (theme: ThemePreference) => Promise<void>;
  refresh: (silent?: boolean) => Promise<void>;
  notify: (text: string, type?: ToastMessage["type"]) => void;
  signInGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
  restoreBackup: (payload: BackupPayload) => Promise<number>;
  accountMap: Map<string, Account>;
  categoryMap: Map<string, Category>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export async function apiRequest<T = unknown>(
  url: string,
  options?: RequestInit
): Promise<T> {
  return firebaseApiRequest<T>(url, options);
}

export function FinanceProvider({ children }: { children: React.ReactNode }) {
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
  const [signingIn, setSigningIn] = useState(false);
  const [signInNeedsBrowser, setSignInNeedsBrowser] = useState(false);
  const [standaloneSignInUrl, setStandaloneSignInUrl] = useState("/");

  const unsubRef = useRef<(() => void) | null>(null);

  const notify = useCallback((text: string, type: ToastMessage["type"] = "success") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  // Register PWA service worker, embedded preview check, and capture install prompt
  useEffect(() => {
    if (typeof window === "undefined") return;
    setStandaloneSignInUrl(getStandaloneSignInUrl());
    if (isEmbeddedPreview()) {
      setSignInNeedsBrowser(true);
    }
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

  // Firebase Auth + Real-Time Firestore Multi-Device Subscriptions
  useEffect(() => {
    let active = true;

    const clearState = () => {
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
    };

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubRef.current) {
        unsubRef.current();
        unsubRef.current = null;
      }

      if (!fbUser) {
        if (!active) return;
        clearState();
        setError(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const profile = await ensureUserBootstrap(fbUser);
        if (!active) return;
        setUser(profile);
        if (profile.theme) {
          setThemeState(profile.theme);
          if (typeof window !== "undefined") {
            window.localStorage.setItem("pfm_theme", profile.theme);
          }
        }

        unsubRef.current = subscribeUserFinanceData(fbUser.uid, {
          onProfile: (p) => {
            setUser(p);
            if (p.theme) {
              setThemeState(p.theme);
              if (typeof window !== "undefined") {
                window.localStorage.setItem("pfm_theme", p.theme);
              }
            }
          },
          onAccounts: setAccounts,
          onCategories: setCategories,
          onTransactions: setTransactions,
          onBudgets: setBudgets,
          onSavingsGoals: setSavingsGoals,
          onSavingsTransactions: setSavingsTransactions,
          onTitlePresets: setTitlePresets,
          onDebts: setDebts,
          onDebtPayments: setDebtPayments,
          onMonthlyBills: setMonthlyBills,
          onBillPresets: setBillPresets,
          onReady: () => {
            if (active) setLoading(false);
          },
          onError: (msg) => {
            if (!active) return;
            setError(msg);
            setLoading(false);
          },
        });
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "ไม่สามารถเชื่อมต่อฐานข้อมูลคลาวด์ได้"
        );
        setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubAuth();
      if (unsubRef.current) {
        unsubRef.current();
        unsubRef.current = null;
      }
    };
  }, []);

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

  const refresh = useCallback(async () => {
    // Firestore onSnapshot syncs automatically in real time across devices
    setError(null);
  }, []);

  const signInGoogle = useCallback(async (): Promise<boolean> => {
    if (signingIn) return false;
    setSigningIn(true);
    try {
      const res = await signInWithGoogle();
      if (res.needsExternalBrowser) {
        setSignInNeedsBrowser(true);
      }
      if (res.errorMessage) {
        notify(res.errorMessage, "error");
        return false;
      }
      if (res.user) {
        setSignInNeedsBrowser(false);
        notify("เข้าสู่ระบบด้วย Google เรียบร้อยแล้ว ข้อมูลจะซิงก์อัตโนมัติทุกเครื่อง!");
        return true;
      }
      return false;
    } finally {
      setSigningIn(false);
    }
  }, [signingIn, notify]);

  const logout = useCallback(async () => {
    await signOutFirebase();
    notify("ออกจากระบบเรียบร้อยแล้ว", "info");
  }, [notify]);

  const restoreBackup = useCallback(async (payload: BackupPayload) => {
    return restoreJsonBackupToFirestore(payload);
  }, []);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const value: FinanceContextValue = {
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
    signInNeedsBrowser,
    standaloneSignInUrl,
    signingIn,
    installPwa,
    setTheme,
    refresh,
    notify,
    signInGoogle,
    logout,
    restoreBackup,
    accountMap,
    categoryMap,
  };

  return (
    <FinanceContext.Provider value={value}>
      {children}
      {/* Toast Notification Container */}
      <div
        aria-live="polite"
        className="no-print fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-50 flex flex-col gap-2 pointer-events-none"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-2xl px-4 py-3 text-sm font-medium shadow-lg border backdrop-blur-md transition-all ${
              toast.type === "success"
                ? "bg-emerald-600/95 text-white border-emerald-500"
                : toast.type === "error"
                ? "bg-rose-600/95 text-white border-rose-500"
                : "bg-slate-800/95 text-white border-slate-700"
            }`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </FinanceContext.Provider>
  );
}

export function useFinance() {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error("useFinance must be used inside FinanceProvider");
  }
  return ctx;
}
