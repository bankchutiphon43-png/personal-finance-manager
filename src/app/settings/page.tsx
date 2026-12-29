"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Shield,
  Smartphone,
  Sun,
  User,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiRequest, useFinance } from "@/components/FinanceProvider";
import { exportTransactionsToCSV, exportTransactionsToExcel } from "@/lib/export";
import type { ThemePreference } from "@/types/finance";

export default function SettingsPage() {
  const {
    user,
    transactions,
    accountMap,
    categoryMap,
    theme,
    setTheme,
    canInstallPwa,
    installPwa,
    refresh,
    notify,
    logout,
  } = useFinance();

  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [adminPasscodeForReset, setAdminPasscodeForReset] = useState("");
  const [resetWithAdminMode, setResetWithAdminMode] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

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
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "อัปเดตโปรไฟล์ไม่สำเร็จ", "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPassword) return;
    if (newPassword.length < 6) {
      notify("รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร", "error");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      notify("รหัสผ่านใหม่และยืนยันรหัสผ่านไม่ตรงกัน", "error");
      return;
    }
    setSavingPassword(true);
    try {
      if (resetWithAdminMode) {
        await apiRequest("/api/auth/forgot-password", {
          method: "POST",
          body: JSON.stringify({
            email: user?.email ?? "",
            admin_passcode: adminPasscodeForReset,
            new_password: newPassword,
          }),
        });
        setAdminPasscodeForReset("");
        setNewPassword("");
        setConfirmNewPassword("");
        setResetWithAdminMode(false);
        notify("รีเซ็ตรหัสผ่านเรียบร้อยแล้ว");
      } else {
        await apiRequest("/api/auth/change-password", {
          method: "POST",
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword,
          }),
        });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmNewPassword("");
        notify("เปลี่ยนรหัสผ่านเรียบร้อยแล้ว");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "ดำเนินการเปลี่ยนรหัสผ่านไม่สำเร็จ", "error");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDownloadJsonBackup = () => {
    window.location.href = "/api/backup";
    notify("กำลังดาวน์โหลดไฟล์สำรองข้อมูล (JSON)");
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
      subtitle="จัดการโปรไฟล์ รหัสผ่าน ผู้ดูแลระบบ ธีมสี การสำรองข้อมูล และการติดตั้งแอปบนมือถือ"
    >
      <div className="max-w-2xl space-y-5">
        {/* Profile Settings */}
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
                ชื่อ-นามสกุล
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
                  อีเมล
                </label>
                <input
                  type="text"
                  value={user?.email ?? ""}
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

        {/* Change / Reset Own Password */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                เปลี่ยนรหัสผ่าน / รีเซ็ตรหัสผ่าน
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setResetWithAdminMode((v) => !v);
                setCurrentPassword("");
                setAdminPasscodeForReset("");
                setNewPassword("");
                setConfirmNewPassword("");
              }}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              {resetWithAdminMode ? "เปลี่ยนด้วยรหัสผ่านเดิม" : "ลืมรหัสผ่านเดิม? รีเซ็ตด้วยรหัสแอดมิน"}
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            {resetWithAdminMode
              ? "ยืนยันด้วยรหัสแอดมินเพื่อตั้งรหัสผ่านใหม่ให้บัญชีนี้ทันทีโดยไม่ต้องใช้รหัสผ่านเดิม"
              : "เปลี่ยนรหัสผ่านเข้าสู่ระบบของบัญชีนี้ได้ทุกเวลา"}
          </p>

          <form onSubmit={handleChangePassword} className="space-y-3.5">
            {resetWithAdminMode ? (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  รหัสแอดมิน (Admin Passcode) *
                </label>
                <input
                  type="password"
                  required
                  value={adminPasscodeForReset}
                  onChange={(e) => setAdminPasscodeForReset(e.target.value)}
                  placeholder="กรอกรหัสแอดมินเพื่อยืนยันการรีเซ็ต"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  รหัสผ่านปัจจุบัน *
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่านเดิม"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  รหัสผ่านใหม่ *
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="อย่างน้อย 6 ตัวอักษร"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  ยืนยันรหัสผ่านใหม่ *
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="px-5 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2"
            >
              {savingPassword ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <KeyRound className="w-4 h-4" />
              )}
              <span>{resetWithAdminMode ? "รีเซ็ตรหัสผ่านใหม่" : "บันทึกรหัสผ่านใหม่"}</span>
            </button>
          </form>
        </section>

        {/* Admin Console Entry */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-900/60 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                ผู้ดูแลระบบ (Admin)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                ตั้งรหัสแอดมิน จัดการบัญชีผู้ใช้งาน รีเซ็ตรหัสผ่าน หรือเพิ่ม/ลบบัญชีผู้ใช้
              </p>
            </div>
          </div>
          <Link
            href="/admin"
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shrink-0"
          >
            <Shield className="w-4 h-4" />
            <span>เข้าหน้าผู้ดูแลระบบ</span>
          </Link>
        </section>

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

        {/* Backup & Export */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <DatabaseBackup className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                สำรองและส่งออกข้อมูล
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ดาวน์โหลดข้อมูลการเงินทั้งหมดเก็บไว้เป็นไฟล์สำรองส่วนตัวได้ทุกเวลา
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
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/60 p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">ออกจากระบบ</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              จบการใช้งานบนอุปกรณ์นี้ ข้อมูลของคุณจะยังคงปลอดภัยอยู่ในฐานข้อมูล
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
      </div>
    </AppShell>
  );
}
