"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  Cloud,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  Smartphone,
  Sun,
  Upload,
  User,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiRequest, useFinance } from "@/components/FinanceProvider";
import { exportTransactionsToCSV, exportTransactionsToExcel } from "@/lib/export";
import type { BackupPayload, ThemePreference } from "@/types/finance";

export default function SettingsPage() {
  const {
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
    accountMap,
    categoryMap,
    theme,
    setTheme,
    canInstallPwa,
    installPwa,
    notify,
    signInGoogle,
    signingIn,
    logout,
    restoreBackup,
  } = useFinance();

  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (user?.full_name) setFullName(user.full_name);
  }, [user?.full_name]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || savingProfile) return;
    setSavingProfile(true);
    try {
      await apiRequest("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ full_name: fullName.trim() }),
      });
      notify("อัปเดตข้อมูลโปรไฟล์เรียบร้อยแล้ว");
    } catch (err) {
      notify(err instanceof Error ? err.message : "อัปเดตโปรไฟล์ไม่สำเร็จ", "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDownloadJsonBackup = () => {
    const payload: BackupPayload = {
      version: "2.0",
      exported_at: new Date().toISOString(),
      accounts,
      categories,
      transactions,
      budgets,
      savings_goals: savingsGoals,
      savings_transactions: savingsTransactions,
      title_presets: titlePresets,
      debts,
      debt_payments: debtPayments,
      monthly_bills: monthlyBills,
      bill_presets: billPresets,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `moneyflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("ดาวน์โหลดไฟล์สำรองข้อมูล (JSON) เรียบร้อยแล้ว");
  };

  const handleRestoreJsonBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || restoring) return;
    setRestoring(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (!Array.isArray(parsed.accounts) || !Array.isArray(parsed.transactions)) {
        throw new Error("รูปแบบไฟล์สำรอง JSON ไม่ถูกต้อง");
      }
      const count = await restoreBackup(parsed);
      notify(`นำเข้าข้อมูล ${count} รายการขึ้นคลาวด์เรียบร้อยแล้ว และซิงก์ไปทุกเครื่องทันที!`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "นำเข้าไฟล์สำรองไม่สำเร็จ", "error");
    } finally {
      setRestoring(false);
      e.target.value = "";
    }
  };

  const handleExportAllExcel = () => {
    const income = transactions
      .filter((t) => t.type === "income")
      .reduce((s, t) => s + t.amount, 0);
    const expense = transactions
      .filter((t) => t.type === "expense")
      .reduce((s, t) => s + t.amount, 0);
    exportTransactionsToExcel(
      transactions,
      accountMap,
      categoryMap,
      { periodLabel: "ข้อมูลทั้งหมด", income, expense, net: income - expense },
      `moneyflow-all-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
    notify("ส่งออกไฟล์ Excel เรียบร้อยแล้ว");
  };

  const handleExportAllCsv = () => {
    exportTransactionsToCSV(
      transactions,
      accountMap,
      categoryMap,
      `moneyflow-all-${new Date().toISOString().slice(0, 10)}.csv`
    );
    notify("ส่งออกไฟล์ CSV เรียบร้อยแล้ว");
  };

  return (
    <AppShell
      title="ตั้งค่า"
      subtitle="จัดการโปรไฟล์ การซิงก์คลาวด์ ธีมสี การสำรองข้อมูล และการติดตั้งแอปบนมือถือ"
    >
      <div className="max-w-2xl space-y-5">
        {/* Cloud Sync Account Status */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900/60 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  ซิงก์ข้อมูลคลาวด์ข้ามอุปกรณ์ (Real-Time)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {user
                    ? `กำลังซิงก์บัญชี ${user.email} อัตโนมัติ — เปิดเว็บนี้บนเครื่องอื่นแล้วเข้าสู่ระบบด้วยบัญชี Google เดียวกัน ข้อมูลจะเหมือนกันทันที`
                    : "เข้าสู่ระบบด้วยบัญชี Google เพื่อเก็บข้อมูลบนคลาวด์และซิงก์ข้ามทุกเครื่องแบบเรียลไทม์"}
                </p>
              </div>
            </div>
            {!user && (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => signInGoogle()}
                className="inline-flex items-center gap-1.5 px-4 min-h-[42px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold shrink-0"
              >
                <LogIn className="w-4 h-4" />
                <span>เข้าสู่ระบบ</span>
              </button>
            )}
          </div>
        </section>

        {/* Profile Settings */}
        {user && (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
            <div className="flex items-center gap-2.5 mb-4">
              <User className="w-5 h-5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                ข้อมูลบัญชีผู้ใช้
              </h2>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  ชื่อที่แสดง
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  maxLength={80}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    บัญชี Google (อีเมล)
                  </label>
                  <input
                    type="text"
                    value={user.email}
                    disabled
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/40 text-sm text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    สกุลเงินหลัก
                  </label>
                  <input
                    type="text"
                    value="บาทไทย — THB (฿)"
                    disabled
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/40 text-sm text-slate-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2"
              >
                {savingProfile ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>บันทึกข้อมูล</span>
              </button>
            </form>
          </section>
        )}

        {/* Theme / Dark Mode */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
          <h2 className="text-base font-bold text-slate-900 dark:text-white mb-1">
            รูปแบบการแสดงผล (Dark Mode)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            เลือกธีมสีที่สบายตาสำหรับการใช้งานทั้งกลางวันและกลางคืน
          </p>
          <div className="grid grid-cols-3 gap-2.5">
            {(
              [
                { key: "light", label: "โหมดสว่าง", icon: Sun },
                { key: "dark", label: "โหมดมืด", icon: Moon },
                { key: "system", label: "ตามระบบ", icon: Monitor },
              ] as Array<{ key: ThemePreference; label: string; icon: typeof Sun }>
            ).map((opt) => {
              const Icon = opt.icon;
              const active = theme === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setTheme(opt.key)}
                  className={`flex flex-col items-center justify-center gap-2 p-3.5 rounded-2xl border text-xs font-semibold transition-all ${
                    active
                      ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Backup, Restore & Export */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <DatabaseBackup className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                สำรอง นำเข้า และส่งออกข้อมูล
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                สำรองข้อมูลเป็นไฟล์ หรือนำเข้าไฟล์ JSON จากเวอร์ชันเก่าเพื่อซิงก์ขึ้นคลาวด์ทันที
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadJsonBackup}
              className="flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold"
            >
              <DatabaseBackup className="w-4 h-4" />
              <span>สำรองไฟล์ JSON</span>
            </button>
            <button
              type="button"
              onClick={handleExportAllExcel}
              className="flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>ส่งออก Excel</span>
            </button>
            <button
              type="button"
              onClick={handleExportAllCsv}
              className="flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Download className="w-4 h-4" />
              <span>ส่งออก CSV</span>
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
              <Upload className="w-4 h-4 text-blue-600" />
              <span>นำเข้า / กู้คืนข้อมูลจากไฟล์สำรอง JSON (ซิงก์ขึ้นคลาวด์ทุกเครื่อง)</span>
            </label>
            <input
              type="file"
              accept="application/json,.json"
              disabled={restoring}
              onChange={handleRestoreJsonBackup}
              className="block w-full text-xs text-slate-500 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 dark:file:bg-blue-500/15 dark:file:text-blue-300"
            />
            {restoring && (
              <p className="text-xs text-blue-600 mt-2 flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>กำลังอัปโหลดข้อมูลขึ้นคลาวด์...</span>
              </p>
            )}
          </div>
        </section>

        {/* PWA Install Guide */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              ติดตั้งลงหน้าจอมือถือ (PWA)
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <strong>สำหรับ iPhone (Safari):</strong> กดปุ่ม <strong>แชร์ (Share)</strong> ด้านล่าง แล้วเลือก{" "}
            <strong>“เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)”</strong> เพื่อใช้งานเต็มหน้าจอเหมือนแอปมือถือ
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <strong>สำหรับ Android (Chrome):</strong> กดปุ่มเมนูมุมขวาบน แล้วเลือก{" "}
            <strong>“ติดตั้งแอป (Install app)”</strong>
          </p>
          {canInstallPwa && (
            <button
              type="button"
              onClick={installPwa}
              className="px-5 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              ติดตั้งแอปลงอุปกรณ์นี้ทันที
            </button>
          )}
        </section>

        {/* Logout */}
        {user && (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/60 p-5 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">ออกจากระบบ</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                จบการใช้งานบนอุปกรณ์นี้ ข้อมูลของคุณจะยังคงปลอดภัยอยู่บนคลาวด์
              </p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span>ออกจากระบบ</span>
            </button>
          </section>
        )}
      </div>
    </AppShell>
  );
}
