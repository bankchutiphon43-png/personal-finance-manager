"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  CalendarClock,
  Cloud,
  ExternalLink,
  Grid2X2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  PiggyBank,
  Plus,
  ReceiptText,
  RefreshCw,
  Settings,
  Sun,
  Tags,
  Target,
  Wallet,
  X,
} from "lucide-react";
import { useFinance } from "@/components/FinanceProvider";

export const MAIN_NAV_ITEMS = [
  { href: "/", label: "Dashboard", shortLabel: "ภาพรวม", icon: LayoutDashboard },
  { href: "/transactions", label: "รายการธุรกรรม", shortLabel: "ธุรกรรม", icon: ArrowLeftRight },
  { href: "/add", label: "เพิ่มรายรับ / รายจ่าย", shortLabel: "เพิ่มรายการ", icon: Plus },
  { href: "/accounts", label: "บัญชีของฉัน", shortLabel: "บัญชี", icon: Wallet },
  { href: "/categories", label: "หมวดหมู่", shortLabel: "หมวดหมู่", icon: Tags },
  { href: "/reports", label: "รายงาน", shortLabel: "รายงาน", icon: BarChart3 },
  { href: "/budgets", label: "งบประมาณ", shortLabel: "งบประมาณ", icon: Target },
  { href: "/savings", label: "เงินออม", shortLabel: "เงินออม", icon: PiggyBank },
  { href: "/debts", label: "หนี้สิน", shortLabel: "หนี้สิน", icon: ReceiptText },
  { href: "/bills", label: "ต้องจ่ายเดือนนี้", shortLabel: "ต้องจ่าย", icon: CalendarClock },
  { href: "/settings", label: "ตั้งค่า", shortLabel: "ตั้งค่า", icon: Settings },
] as const;

export function AppShell({
  title,
  subtitle,
  headerAction,
  children,
}: {
  title: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const {
    user,
    loading,
    error,
    refresh,
    resolvedDark,
    setTheme,
    signInGoogle,
    signingIn,
    signInNeedsBrowser,
    standaloneSignInUrl,
    logout,
  } = useFinance();
  const [menuOpen, setMenuOpen] = useState(false);

  const toggleDark = () => {
    setTheme(resolvedDark ? "light" : "dark");
  };

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-68 lg:fixed lg:inset-y-0 border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 z-30">
        <div className="flex items-center gap-3 px-6 h-16 border-b border-slate-100 dark:border-slate-800">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-emerald-500 flex items-center justify-center text-white shadow-sm">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <p className="font-bold text-base tracking-tight text-slate-900 dark:text-white leading-tight">
              MoneyFlow
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              ซิงก์คลาวด์ทุกอุปกรณ์
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {MAIN_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            const isAdd = item.href === "/add";
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isAdd && !active
                    ? "bg-gradient-to-r from-blue-600 to-blue-700 text-white shadow-sm hover:from-blue-700 hover:to-blue-800 my-2"
                    : active
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white"
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between px-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {user ? user.full_name : "ยังไม่ได้เข้าสู่ระบบ"}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {user ? user.email : "เข้าสู่ระบบเพื่อซิงก์ทุกเครื่อง"}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleDark}
              aria-label="สลับโหมดมืด/สว่าง"
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
            >
              {resolvedDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
          {user ? (
            <button
              type="button"
              onClick={logout}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              ออกจากระบบ
            </button>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={() => signInGoogle()}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-emerald-600 hover:from-blue-700 hover:to-emerald-700 disabled:opacity-60 shadow-sm transition-all"
            >
              <LogIn className="w-4 h-4" />
              {signingIn ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบด้วย Google"}
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-68 flex flex-col min-h-dvh">
        {/* Sticky Mobile & Desktop Top Header */}
        <header className="no-print sticky top-0 z-20 bg-white/85 dark:bg-slate-900/85 backdrop-blur-lg border-b border-slate-200/70 dark:border-slate-800 safe-pt">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Link
                href="/"
                className="lg:hidden w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-emerald-500 flex items-center justify-center text-white shrink-0 shadow-sm"
              >
                <Wallet className="w-4 h-4" />
              </Link>
              <div className="min-w-0">
                <h1 className="text-base sm:text-xl font-bold text-slate-900 dark:text-white truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {user && (
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800">
                  <Cloud className="w-3.5 h-3.5" />
                  <span>ซิงก์เรียลไทม์</span>
                </span>
              )}
              {headerAction}
              <button
                type="button"
                onClick={() => refresh(false)}
                aria-label="รีเฟรชข้อมูล"
                className="p-2.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-blue-600" : ""}`} />
              </button>
              <button
                type="button"
                onClick={toggleDark}
                aria-label="สลับโหมดมืด/สว่าง"
                className="lg:hidden p-2.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
              >
                {resolvedDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 pb-28 lg:pb-10">
          {!loading && !user && (
            <div className="no-print mb-5 rounded-3xl bg-gradient-to-r from-blue-600 to-emerald-600 p-4 sm:p-5 text-white shadow-lg shadow-blue-600/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                  <Cloud className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-bold">เข้าสู่ระบบด้วย Google เพื่อซิงก์ข้อมูลทุกเครื่อง</p>
                  <p className="text-xs text-blue-50 mt-0.5 leading-relaxed">
                    ล็อกอินบัญชี Google เดียวกันบนมือถือและคอมพิวเตอร์ ข้อมูลรายรับ–รายจ่าย บัญชี หนี้สิน และรายการต้องจ่ายจะตรงกันอัตโนมัติแบบเรียลไทม์
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => signInGoogle()}
                  className="px-4 min-h-[42px] rounded-xl bg-white text-blue-700 hover:bg-blue-50 disabled:opacity-60 text-xs font-bold shadow-sm inline-flex items-center gap-1.5"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{signingIn ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบด้วย Google"}</span>
                </button>
                {signInNeedsBrowser && (
                  <a
                    href={standaloneSignInUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 min-h-[42px] rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open in Browser to Sign In</span>
                  </a>
                )}
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => refresh(false)}
                className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 self-start sm:self-auto"
              >
                ลองใหม่
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-32 rounded-3xl bg-slate-200/80 dark:bg-slate-800/80" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
                <div className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
                <div className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
                <div className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
              </div>
              <div className="h-64 rounded-3xl bg-slate-200/60 dark:bg-slate-800/60" />
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (iPhone & Android Touch-Friendly) */}
      <nav className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-slate-200/80 dark:border-slate-800 safe-pb">
        <div className="grid grid-cols-5 items-center max-w-lg mx-auto px-2 pt-1.5 pb-1">
          <Link
            href="/"
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[11px] font-medium transition-colors ${
              pathname === "/"
                ? "text-blue-600 dark:text-blue-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span>ภาพรวม</span>
          </Link>

          <Link
            href="/transactions"
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[11px] font-medium transition-colors ${
              pathname === "/transactions"
                ? "text-blue-600 dark:text-blue-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <ArrowLeftRight className="w-5 h-5" />
            <span>ธุรกรรม</span>
          </Link>

          <div className="flex justify-center -mt-6">
            <Link
              href="/add"
              aria-label="เพิ่มรายรับ / รายจ่าย"
              className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-emerald-500 text-white shadow-lg shadow-blue-600/30 flex items-center justify-center active:scale-95 transition-transform"
            >
              <Plus className="w-7 h-7 stroke-[2.5]" />
            </Link>
          </div>

          <Link
            href="/reports"
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[11px] font-medium transition-colors ${
              pathname === "/reports"
                ? "text-blue-600 dark:text-blue-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <BarChart3 className="w-5 h-5" />
            <span>รายงาน</span>
          </Link>

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-xl text-[11px] font-medium transition-colors ${
              ["/accounts", "/categories", "/budgets", "/savings", "/settings"].includes(pathname)
                ? "text-blue-600 dark:text-blue-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            <Grid2X2 className="w-5 h-5" />
            <span>เมนู</span>
          </button>
        </div>
      </nav>

      {/* Mobile Full Menu Bottom Sheet (All 9 Sections) */}
      {menuOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="w-full bg-white dark:bg-slate-900 rounded-t-3xl p-5 safe-pb shadow-2xl border-t border-slate-200 dark:border-slate-800 max-h-[85dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <Menu className="w-5 h-5 text-blue-600" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  เมนูทั้งหมด
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 mb-5">
              {MAIN_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={`flex flex-col items-center justify-center gap-2 p-3.5 rounded-2xl border text-center transition-all active:scale-95 ${
                      active
                        ? "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-500/15 dark:border-blue-500/30 dark:text-blue-300"
                        : "bg-slate-50 border-slate-200/70 text-slate-700 dark:bg-slate-800/60 dark:border-slate-700/60 dark:text-slate-200"
                    }`}
                  >
                    <Icon className="w-6 h-6" />
                    <span className="text-xs font-medium leading-tight">{item.shortLabel}</span>
                  </Link>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="min-w-0 pr-3">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {user?.full_name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {user?.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  logout();
                }}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400 text-xs font-semibold shrink-0"
              >
                <LogOut className="w-4 h-4" />
                ออกจากระบบ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
