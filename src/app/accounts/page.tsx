"use client";

import React, { useMemo, useState } from "react";
import { Edit3, Loader2, Plus, Trash2, Wallet, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiRequest, useFinance } from "@/components/FinanceProvider";
import { IconGlyph } from "@/components/IconGlyph";
import { ACCOUNT_TYPE_META, COLOR_PALETTE } from "@/lib/constants";
import { formatTHB } from "@/lib/format";
import type { Account, AccountType } from "@/types/finance";

const ACCOUNT_TYPES: AccountType[] = ["cash", "bank", "ewallet", "savings"];

export default function AccountsPage() {
  const { accounts, refresh, notify } = useFinance();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("bank");
  const [balance, setBalance] = useState("0");
  const [color, setColor] = useState("#2563EB");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deletingAcc, setDeletingAcc] = useState<Account | null>(null);
  const [deleting, setDeleting] = useState(false);

  const totalBalance = useMemo(
    () => accounts.reduce((sum, a) => sum + a.balance, 0),
    [accounts]
  );

  const byType = useMemo(() => {
    return ACCOUNT_TYPES.map((t) => {
      const items = accounts.filter((a) => a.type === t);
      return {
        type: t,
        meta: ACCOUNT_TYPE_META[t],
        items,
        subtotal: items.reduce((s, a) => s + a.balance, 0),
      };
    });
  }, [accounts]);

  const openCreate = (presetType: AccountType = "bank") => {
    setEditing(null);
    setName("");
    setType(presetType);
    setBalance("0");
    setColor(ACCOUNT_TYPE_META[presetType].defaultColor);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (acc: Account) => {
    setEditing(acc);
    setName(acc.name);
    setType(acc.type);
    setBalance(String(acc.balance));
    setColor(acc.color);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);

    const numBal = Number(balance);
    if (!name.trim()) {
      setFormError("กรุณากรอกชื่อบัญชี");
      return;
    }
    if (!Number.isFinite(numBal)) {
      setFormError("ยอดเงินต้องเป็นตัวเลขที่ถูกต้อง");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        type,
        balance: numBal,
        color,
        icon: ACCOUNT_TYPE_META[type].icon,
      };
      if (editing) {
        await apiRequest(`/api/accounts/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        notify("แก้ไขบัญชีเรียบร้อยแล้ว");
      } else {
        await apiRequest("/api/accounts", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        notify("เพิ่มบัญชีใหม่เรียบร้อยแล้ว");
      }
      setModalOpen(false);
      await refresh(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "บันทึกบัญชีไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingAcc || deleting) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/accounts/${deletingAcc.id}`, { method: "DELETE" });
      notify("ลบบัญชีเรียบร้อยแล้ว");
      setDeletingAcc(null);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ลบบัญชีไม่สำเร็จ", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell
      title="บัญชีของฉัน"
      subtitle="จัดการเงินสด บัญชีธนาคาร E-Wallet และบัญชีเงินออม"
      headerAction={
        <button
          type="button"
          onClick={() => openCreate("bank")}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>เพิ่มบัญชี</span>
        </button>
      }
    >
      <div className="space-y-6">
        {/* Total Balance Banner */}
        <section className="rounded-3xl bg-gradient-to-r from-blue-600 to-emerald-600 p-6 text-white shadow-lg shadow-blue-600/20">
          <p className="text-xs sm:text-sm text-blue-100 font-medium">
            ยอดเงินรวมทุกบัญชี ({accounts.length} บัญชี)
          </p>
          <p className="text-3xl sm:text-4xl font-bold tabular-nums mt-1.5">
            {formatTHB(totalBalance)}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-5">
            {byType.map((group) => (
              <div
                key={group.type}
                className="rounded-2xl bg-white/15 backdrop-blur-sm px-3.5 py-2.5"
              >
                <p className="text-[11px] text-blue-100">{group.meta.label}</p>
                <p className="text-sm font-bold tabular-nums mt-0.5">
                  {formatTHB(group.subtotal)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Accounts by Group */}
        {accounts.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center">
            <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Wallet className="w-7 h-7" />
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              ยังไม่มีบัญชีในระบบ
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-5">
              เพิ่มบัญชีเงินสด ธนาคาร E-Wallet หรือบัญชีเงินออม เพื่อเริ่มติดตามยอดเงินของคุณ
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {ACCOUNT_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => openCreate(t)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-blue-50 hover:text-blue-700 dark:bg-slate-800 dark:hover:bg-blue-500/15 text-xs font-semibold transition-colors"
                >
                  + {ACCOUNT_TYPE_META[t].label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {byType
              .filter((g) => g.items.length > 0)
              .map((group) => (
                <section key={group.type} className="space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                      {group.meta.label} ({group.items.length})
                    </h2>
                    <span className="text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
                      รวม {formatTHB(group.subtotal)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {group.items.map((acc) => (
                      <div
                        key={acc.id}
                        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col justify-between gap-4 hover:shadow-md transition-shadow"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-sm"
                              style={{ backgroundColor: acc.color }}
                            >
                              <IconGlyph name={acc.icon} className="w-5 h-5" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                {acc.name}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {ACCOUNT_TYPE_META[acc.type].label}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(acc)}
                              aria-label="แก้ไขบัญชี"
                              className="p-2 rounded-xl text-slate-400 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-500/15"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingAcc(acc)}
                              aria-label="ลบบัญชี"
                              className="p-2 rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-baseline justify-between">
                          <span className="text-[11px] text-slate-400">ยอดเงินคงเหลือ</span>
                          <span
                            className={`text-lg font-bold tabular-nums ${
                              acc.balance < 0
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-slate-900 dark:text-white"
                            }`}
                          >
                            {formatTHB(acc.balance)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
          </div>
        )}
      </div>

      {/* Add / Edit Account Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {editing ? "แก้ไขบัญชี" : "เพิ่มบัญชีใหม่"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  ประเภทบัญชี
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {ACCOUNT_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setType(t);
                        setColor(ACCOUNT_TYPE_META[t].defaultColor);
                      }}
                      className={`flex items-center gap-2 p-2.5 min-h-[44px] rounded-xl border text-xs font-semibold transition-all ${
                        type === t
                          ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                          : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      <IconGlyph name={ACCOUNT_TYPE_META[t].icon} className="w-4 h-4" />
                      <span>{ACCOUNT_TYPE_META[t].label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  ชื่อบัญชี *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="เช่น กสิกรไทย ออมทรัพย์, เงินสดกระเป๋า"
                  maxLength={80}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {editing ? "ยอดเงินปัจจุบัน (บาท)" : "ยอดเงินเริ่มต้น (บาท)"}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  value={balance}
                  onChange={(e) => setBalance(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  สีประจำบัญชี
                </label>
                <div className="flex flex-wrap gap-2">
                  {COLOR_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`w-8 h-8 rounded-full transition-transform ${
                        color === c ? "ring-2 ring-offset-2 ring-blue-600 scale-110" : ""
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              {formError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{formError}</p>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[46px] rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{editing ? "บันทึกการแก้ไข" : "สร้างบัญชี"}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Delete Account Modal */}
      {deletingAcc && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDeletingAcc(null)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              ยืนยันการลบบัญชี “{deletingAcc.name}”?
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              การลบบัญชีจะลบรายการธุรกรรมที่ผูกกับบัญชีนี้ทั้งหมดและไม่สามารถย้อนกลับได้
            </p>
            <div className="flex gap-2.5 mt-5">
              <button
                type="button"
                onClick={() => setDeletingAcc(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                {deleting ? "กำลังลบ..." : "ลบบัญชี"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
