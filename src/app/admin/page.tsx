"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { apiRequest, useFinance } from "@/components/FinanceProvider";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { formatThaiDate } from "@/lib/format";

interface AdminStatus {
  configured: boolean;
  authenticated: boolean;
  usingEnvPasscode: boolean;
  storageMode: "supabase" | "sqlite";
}

interface AdminUserSummary {
  id: string;
  email: string;
  full_name: string;
  created_at: string;
  updated_at: string;
  accounts_count: number;
  transactions_count: number;
  bills_count: number;
}

export default function AdminPage() {
  const { user: currentUser, notify } = useFinance();

  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  // Auth / Setup form
  const [passcode, setPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Modals
  const [showChangePassModal, setShowChangePassModal] = useState(false);
  const [curAdminPass, setCurAdminPass] = useState("");
  const [nextAdminPass, setNextAdminPass] = useState("");
  const [nextAdminConfirm, setNextAdminConfirm] = useState("");

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");

  const [resetTarget, setResetTarget] = useState<AdminUserSummary | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirm, setResetConfirm] = useState("");

  const [editTarget, setEditTarget] = useState<AdminUserSummary | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<AdminUserSummary | null>(null);
  const [modalSaving, setModalSaving] = useState(false);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setUsersError(null);
    try {
      const st = await apiRequest<AdminStatus>("/api/admin/status");
      setStatus(st);
      if (st.authenticated) {
        try {
          const res = await apiRequest<{ users: AdminUserSummary[] }>("/api/admin/users");
          setUsers(res.users ?? []);
        } catch (err) {
          setUsersError(err instanceof Error ? err.message : "ไม่สามารถโหลดรายชื่อผู้ใช้ได้");
        }
      } else {
        setUsers([]);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "ไม่สามารถตรวจสอบสถานะได้");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.full_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }, [users, search]);

  const totalTransactions = useMemo(
    () => users.reduce((sum, u) => sum + Number(u.transactions_count || 0), 0),
    [users]
  );

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authSubmitting) return;
    setAuthError(null);
    if (passcode.length < 6) {
      setAuthError("รหัสแอดมินต้องมีอย่างน้อย 6 ตัวอักษร");
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError("รหัสแอดมินและยืนยันรหัสไม่ตรงกัน");
      return;
    }
    setAuthSubmitting(true);
    try {
      await apiRequest("/api/admin/auth", {
        method: "POST",
        body: JSON.stringify({ action: "setup", passcode }),
      });
      setPasscode("");
      setConfirmPasscode("");
      notify("ตั้งรหัสแอดมินเรียบร้อยแล้ว");
      await loadAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "ตั้งรหัสแอดมินไม่สำเร็จ");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authSubmitting) return;
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      await apiRequest("/api/admin/auth", {
        method: "POST",
        body: JSON.stringify({ action: "login", passcode }),
      });
      setPasscode("");
      notify("เข้าสู่โหมดผู้ดูแลระบบเรียบร้อยแล้ว");
      await loadAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "รหัสแอดมินไม่ถูกต้อง");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleAdminLogout = async () => {
    await apiRequest("/api/admin/auth", { method: "DELETE" }).catch(() => {});
    notify("ออกจากโหมดผู้ดูแลระบบแล้ว", "info");
    await loadAdminData();
  };

  const handleChangeAdminPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modalSaving) return;
    if (nextAdminPass.length < 6) {
      notify("รหัสแอดมินใหม่ต้องมีอย่างน้อย 6 ตัวอักษร", "error");
      return;
    }
    if (nextAdminPass !== nextAdminConfirm) {
      notify("รหัสแอดมินใหม่และยืนยันรหัสไม่ตรงกัน", "error");
      return;
    }
    setModalSaving(true);
    try {
      await apiRequest("/api/admin/auth", {
        method: "POST",
        body: JSON.stringify({
          action: "change-passcode",
          current_passcode: curAdminPass,
          new_passcode: nextAdminPass,
        }),
      });
      notify("เปลี่ยนรหัสแอดมินเรียบร้อยแล้ว");
      setShowChangePassModal(false);
      setCurAdminPass("");
      setNextAdminPass("");
      setNextAdminConfirm("");
    } catch (err) {
      notify(err instanceof Error ? err.message : "เปลี่ยนรหัสแอดมินไม่สำเร็จ", "error");
    } finally {
      setModalSaving(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (modalSaving) return;
    if (newUserPassword.length < 6) {
      notify("รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร", "error");
      return;
    }
    setModalSaving(true);
    try {
      await apiRequest("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({
          full_name: newUserName.trim(),
          email: newUserEmail.trim(),
          password: newUserPassword,
        }),
      });
      notify(`สร้างบัญชี “${newUserName.trim()}” เรียบร้อยแล้ว`);
      setShowCreateModal(false);
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPassword("");
      await loadAdminData();
    } catch (err) {
      notify(err instanceof Error ? err.message : "สร้างบัญชีไม่สำเร็จ", "error");
    } finally {
      setModalSaving(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || modalSaving) return;
    if (resetPassword.length < 6) {
      notify("รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร", "error");
      return;
    }
    if (resetPassword !== resetConfirm) {
      notify("รหัสผ่านใหม่และยืนยันรหัสผ่านไม่ตรงกัน", "error");
      return;
    }
    setModalSaving(true);
    try {
      await apiRequest(`/api/admin/users/${resetTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({ new_password: resetPassword }),
      });
      notify(`รีเซ็ตรหัสผ่านให้ “${resetTarget.full_name}” เรียบร้อยแล้ว`);
      setResetTarget(null);
      setResetPassword("");
      setResetConfirm("");
    } catch (err) {
      notify(err instanceof Error ? err.message : "รีเซ็ตรหัสผ่านไม่สำเร็จ", "error");
    } finally {
      setModalSaving(false);
    }
  };

  const handleEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || modalSaving) return;
    setModalSaving(true);
    try {
      await apiRequest(`/api/admin/users/${editTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: editName.trim(),
          email: editEmail.trim(),
        }),
      });
      notify("อัปเดตข้อมูลผู้ใช้งานเรียบร้อยแล้ว");
      setEditTarget(null);
      await loadAdminData();
    } catch (err) {
      notify(err instanceof Error ? err.message : "อัปเดตข้อมูลไม่สำเร็จ", "error");
    } finally {
      setModalSaving(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget || modalSaving) return;
    setModalSaving(true);
    try {
      await apiRequest(`/api/admin/users/${deleteTarget.id}`, { method: "DELETE" });
      notify(`ลบบัญชี “${deleteTarget.full_name}” เรียบร้อยแล้ว`);
      setDeleteTarget(null);
      await loadAdminData();
    } catch (err) {
      notify(err instanceof Error ? err.message : "ลบบัญชีไม่สำเร็จ", "error");
    } finally {
      setModalSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex items-center gap-2.5 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
          <span>กำลังโหลดระบบผู้ดูแล...</span>
        </div>
      </div>
    );
  }

  // First-time Admin Setup OR Admin Login
  if (!status?.configured || !status?.authenticated) {
    const isSetup = !status?.configured;
    return (
      <div className="min-h-dvh flex flex-col justify-center items-center px-4 py-8 bg-gradient-to-br from-slate-50 via-indigo-50/50 to-blue-50/50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
        <div className="w-full max-w-md">
          <div className="text-center mb-6">
            <div className="w-16 h-16 mx-auto mb-4 rounded-3xl bg-gradient-to-br from-indigo-600 to-slate-900 flex items-center justify-center text-white shadow-lg shadow-indigo-600/25">
              <Shield className="w-8 h-8" />
            </div>
            <span className="inline-block px-3 py-1 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold mb-2">
              ADMIN CONSOLE
            </span>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {isSetup ? "ตั้งรหัสแอดมินครั้งแรก" : "เข้าสู่โหมดผู้ดูแลระบบ"}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {isSetup
                ? "กำหนดรหัสผ่านแอดมินสำหรับจัดการบัญชีและรีเซ็ตรหัสผ่านผู้ใช้งาน"
                : "กรอกรหัสแอดมินเพื่อเข้าจัดการบัญชีและรหัสผ่านผู้ใช้งาน"}
            </p>
          </div>

          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl p-6 sm:p-7">
            <form onSubmit={isSetup ? handleSetup : handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {isSetup ? "รหัสแอดมินใหม่ (อย่างน้อย 6 ตัวอักษร)" : "รหัสแอดมิน"}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder={isSetup ? "กำหนดรหัสแอดมิน" : "กรอกรหัสแอดมิน"}
                    minLength={isSetup ? 6 : 1}
                    required
                    className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {isSetup && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    ยืนยันรหัสแอดมิน
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      value={confirmPasscode}
                      onChange={(e) => setConfirmPasscode(e.target.value)}
                      placeholder="กรอกรหัสแอดมินอีกครั้ง"
                      minLength={6}
                      required
                      className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 disabled:opacity-60 text-white text-sm font-semibold shadow-md flex items-center justify-center gap-2"
              >
                {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isSetup ? "บันทึกรหัสแอดมินและเข้าใช้งาน" : "ปลดล็อกโหมดแอดมิน"}</span>
              </button>
            </form>

            <Link
              href={currentUser ? "/settings" : "/auth"}
              className="mt-3 w-full min-h-[44px] rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>กลับไปหน้า{currentUser ? "ตั้งค่า" : "เข้าสู่ระบบ"}</span>
            </Link>

            <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                รหัสแอดมินถูกเข้ารหัสแบบ Salted scrypt ในฐานข้อมูลฝั่งเซิร์ฟเวอร์ และสามารถเปลี่ยนได้ทุกเมื่อภายในหน้าจัดการ
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 pb-12">
      <header className="sticky top-0 z-20 bg-white/90 dark:bg-slate-900/90 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 min-h-[60px] py-2 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-slate-900 text-white flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
                จัดการบัญชีผู้ใช้งาน (Admin)
              </h1>
              <p className="text-[11px] text-slate-500">
                รีเซ็ตรหัสผ่าน เพิ่ม แก้ไข และลบบัญชีผู้ใช้
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!status.usingEnvPasscode && (
              <button
                type="button"
                onClick={() => setShowChangePassModal(true)}
                className="px-3 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                เปลี่ยนรหัสแอดมิน
              </button>
            )}
            <Link
              href={currentUser ? "/settings" : "/auth"}
              className="px-3 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              กลับหน้าหลัก
            </Link>
            <button
              type="button"
              onClick={handleAdminLogout}
              className="px-3.5 min-h-[38px] rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>ออก</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-3xl bg-gradient-to-br from-indigo-600 to-blue-600 p-4 text-white shadow-md">
            <p className="text-xs text-indigo-100 flex items-center gap-1.5">
              <Users className="w-4 h-4" />
              <span>ผู้ใช้งานทั้งหมด</span>
            </p>
            <p className="text-2xl font-bold mt-1 tabular-nums">{users.length} บัญชี</p>
          </div>
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
            <p className="text-xs text-slate-500">ธุรกรรมรวมทุกบัญชี</p>
            <p className="text-2xl font-bold mt-1 tabular-nums text-slate-900 dark:text-white">
              {totalTransactions.toLocaleString("th-TH")} รายการ
            </p>
          </div>
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
            <p className="text-xs text-slate-500">โหมดฐานข้อมูล</p>
            <p className="text-sm font-bold mt-2 text-slate-900 dark:text-white">
              {status.storageMode === "sqlite" ? "Local SQLite (พร้อมใช้งาน)" : "Supabase PostgreSQL"}
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-indigo-50/80 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-800 px-4 py-3 text-xs text-indigo-900 dark:text-indigo-200 leading-relaxed">
          <strong>ความปลอดภัยของรหัสผ่าน:</strong> รหัสผ่านของผู้ใช้งานถูกเข้ารหัสทางเดียว (Salted scrypt) จึงไม่สามารถแสดงรหัสเดิมได้ หากผู้ใช้ลืมรหัสผ่าน แอดมินสามารถกด{" "}
          <strong>“รีเซ็ตรหัสผ่าน”</strong> เพื่อตั้งรหัสผ่านใหม่ให้ได้ทันที
        </div>

        {usersError ? (
          <div
            role="alert"
            className="rounded-3xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-5 text-sm text-amber-800 dark:text-amber-200"
          >
            {usersError}
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหาชื่อหรืออีเมลผู้ใช้งาน..."
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="px-5 min-h-[44px] rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มผู้ใช้งานใหม่</span>
              </button>
            </div>

            {filteredUsers.length === 0 ? (
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center text-xs text-slate-400">
                {search ? "ไม่พบบัญชีผู้ใช้งานที่ตรงกับคำค้นหา" : "ยังไม่มีบัญชีผู้ใช้งานในระบบ"}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredUsers.map((u) => {
                  const isCurrent = currentUser?.id === u.id;
                  const initial = (u.full_name || u.email || "?").trim().charAt(0).toUpperCase();
                  return (
                    <div
                      key={u.id}
                      className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white font-bold flex items-center justify-center shrink-0 text-base">
                          {initial}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {u.full_name || "ไม่ระบุชื่อ"}
                            </p>
                            {isCurrent && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                                กำลังใช้งานอยู่
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {u.email}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-1">
                            สร้างเมื่อ {formatThaiDate(u.created_at)} • {u.accounts_count} บัญชีเงิน •{" "}
                            {u.transactions_count} ธุรกรรม • {u.bills_count} รายการต้องจ่าย
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(u);
                            setResetPassword("");
                            setResetConfirm("");
                          }}
                          className="px-3.5 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>รีเซ็ตรหัสผ่าน</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditTarget(u);
                            setEditName(u.full_name);
                            setEditEmail(u.email);
                          }}
                          className="px-3 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>แก้ไข</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(u)}
                          className="px-3 min-h-[40px] rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>ลบ</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {/* Change Admin Passcode Modal */}
      {showChangePassModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !modalSaving && setShowChangePassModal(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">เปลี่ยนรหัสแอดมิน</h3>
              <button
                type="button"
                onClick={() => setShowChangePassModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleChangeAdminPasscode} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">รหัสแอดมินปัจจุบัน *</label>
                <input
                  type="password"
                  required
                  value={curAdminPass}
                  onChange={(e) => setCurAdminPass(e.target.value)}
                  placeholder="กรอกรหัสแอดมินเดิม"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">รหัสแอดมินใหม่ *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={nextAdminPass}
                  onChange={(e) => setNextAdminPass(e.target.value)}
                  placeholder="อย่างน้อย 6 ตัวอักษร"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">ยืนยันรหัสแอดมินใหม่ *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={nextAdminConfirm}
                  onChange={(e) => setNextAdminConfirm(e.target.value)}
                  placeholder="กรอกรหัสแอดมินใหม่อีกครั้ง"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={modalSaving}
                className="w-full min-h-[46px] rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                {modalSaving ? "กำลังบันทึก..." : "บันทึกรหัสแอดมินใหม่"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !modalSaving && setShowCreateModal(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">สร้างบัญชีผู้ใช้งานใหม่</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">ชื่อ-นามสกุล *</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="เช่น สมชาย ใจดี"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">อีเมล *</label>
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">รหัสผ่านเริ่มต้น *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="อย่างน้อย 6 ตัวอักษร"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={modalSaving}
                className="w-full min-h-[46px] rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                {modalSaving ? "กำลังสร้างบัญชี..." : "สร้างบัญชีผู้ใช้งาน"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Reset User Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !modalSaving && setResetTarget(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">รีเซ็ตรหัสผ่านผู้ใช้งาน</h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3.5 text-xs mb-4">
              <p className="font-bold text-slate-900 dark:text-white">{resetTarget.full_name}</p>
              <p className="text-slate-500 mt-0.5">{resetTarget.email}</p>
            </div>
            <form onSubmit={handleResetPassword} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">รหัสผ่านใหม่ *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="อย่างน้อย 6 ตัวอักษร"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">ยืนยันรหัสผ่านใหม่ *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetConfirm}
                  onChange={(e) => setResetConfirm(e.target.value)}
                  placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={modalSaving}
                className="w-full min-h-[46px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                {modalSaving ? "กำลังบันทึก..." : "บันทึกรหัสผ่านใหม่"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !modalSaving && setEditTarget(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">แก้ไขข้อมูลผู้ใช้งาน</h3>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleEditUser} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">ชื่อ-นามสกุล *</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">อีเมล *</label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={modalSaving}
                className="w-full min-h-[46px] rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                {modalSaving ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete User Modal */}
      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `ยืนยันการลบบัญชี “${deleteTarget.full_name}”?` : ""}
        description={
          deleteTarget
            ? `อีเมล: ${deleteTarget.email} • บัญชีการเงิน ${deleteTarget.accounts_count} บัญชี • ธุรกรรม ${deleteTarget.transactions_count} รายการ`
            : ""
        }
        warning="คำเตือน: ข้อมูลการเงิน หนี้สิน งบประมาณ และรายการที่ต้องจ่ายทั้งหมดของผู้ใช้รายนี้จะถูกลบถาวร ไม่สามารถกู้คืนได้"
        confirmLabel="ลบบัญชีผู้ใช้"
        loading={modalSaving}
        onConfirm={handleDeleteUser}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
