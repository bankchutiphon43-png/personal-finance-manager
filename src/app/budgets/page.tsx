"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { apiRequest, useFinance } from "@/components/FinanceProvider";
import { IconGlyph } from "@/components/IconGlyph";
import { formatTHB, formatThaiMonth, getCurrentMonthISO, shiftMonth } from "@/lib/format";

export default function BudgetsPage() {
  const { budgets, categories, transactions, categoryMap, refresh, notify } = useFinance();

  const [month, setMonth] = useState(getCurrentMonthISO());
  const [modalOpen, setModalOpen] = useState(false);
  const [categoryId, setCategoryId] = useState<string>(""); // "" = overall monthly budget
  const [amount, setAmount] = useState("");
  const [threshold, setThreshold] = useState("80");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingBudget, setDeletingBudget] = useState<{ id: string; label: string; amount: number } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === "expense"),
    [categories]
  );

  const monthExpenses = useMemo(() => {
    let total = 0;
    const byCategory = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== "expense") continue;
      if (tx.transaction_date.slice(0, 7) !== month) continue;
      total += tx.amount;
      if (tx.category_id) {
        byCategory.set(tx.category_id, (byCategory.get(tx.category_id) ?? 0) + tx.amount);
      }
    }
    return { total, byCategory };
  }, [transactions, month]);

  const monthBudgets = useMemo(() => {
    return budgets
      .filter((b) => b.month === month)
      .map((b) => {
        const spent = b.category_id
          ? monthExpenses.byCategory.get(b.category_id) ?? 0
          : monthExpenses.total;
        const remaining = b.amount - spent;
        const percent = b.amount > 0 ? (spent / b.amount) * 100 : 0;
        const status: "ok" | "warning" | "exceeded" =
          percent > 100 ? "exceeded" : percent >= b.alert_threshold ? "warning" : "ok";
        return {
          ...b,
          spent,
          remaining,
          percent,
          status,
          category: b.category_id ? categoryMap.get(b.category_id) ?? null : null,
        };
      })
      .sort((a, b) => (a.category_id === null ? -1 : b.category_id === null ? 1 : b.percent - a.percent));
  }, [budgets, month, monthExpenses, categoryMap]);

  const alerts = useMemo(
    () => monthBudgets.filter((b) => b.status === "exceeded" || b.status === "warning"),
    [monthBudgets]
  );

  const openCreate = (presetCategoryId = "") => {
    const existing = monthBudgets.find((b) => (b.category_id ?? "") === presetCategoryId);
    setCategoryId(presetCategoryId);
    setAmount(existing ? String(existing.amount) : "");
    setThreshold(existing ? String(existing.alert_threshold) : "80");
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);

    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      setFormError("กรุณาระบุวงเงินงบประมาณมากกว่า 0 บาท");
      return;
    }

    setSaving(true);
    try {
      await apiRequest("/api/budgets", {
        method: "POST",
        body: JSON.stringify({
          month,
          category_id: categoryId || null,
          amount: num,
          alert_threshold: Number(threshold) || 80,
        }),
      });
      notify("บันทึกงบประมาณเรียบร้อยแล้ว");
      setModalOpen(false);
      await refresh(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "บันทึกงบประมาณไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteBudget = async () => {
    if (!deletingBudget || deleting) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/budgets/${deletingBudget.id}`, { method: "DELETE" });
      notify("ลบงบประมาณเรียบร้อยแล้ว");
      setDeletingBudget(null);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ลบงบประมาณไม่สำเร็จ", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell
      title="งบประมาณ"
      subtitle="วางแผนควบคุมค่าใช้จ่ายรายเดือนและแยกตามหมวดหมู่ พร้อมแจ้งเตือนเมื่อใช้เกินงบ"
      headerAction={
        <button
          type="button"
          onClick={() => openCreate("")}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>ตั้งงบประมาณ</span>
        </button>
      }
    >
      <div className="space-y-5">
        {/* Month Selector */}
        <div className="flex items-center justify-between rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-4 py-3">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="เดือนก่อนหน้า"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="text-center">
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {formatThaiMonth(month)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              รายจ่ายรวมเดือนนี้ {formatTHB(monthExpenses.total)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="เดือนถัดไป"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Budget Alert Banner */}
        {alerts.length > 0 && (
          <div
            role="alert"
            className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-4 space-y-1.5"
          >
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-bold text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>แจ้งเตือนงบประมาณ ({alerts.length} รายการ)</span>
            </div>
            <ul className="text-xs text-rose-700/90 dark:text-rose-300/90 space-y-1 pl-6 list-disc">
              {alerts.map((a) => (
                <li key={a.id}>
                  <strong>{a.category ? a.category.name : "งบประมาณรวมทั้งเดือน"}</strong>:{" "}
                  {a.status === "exceeded"
                    ? `ใช้เกินงบแล้ว ${formatTHB(Math.abs(a.remaining))} (${a.percent.toFixed(0)}%)`
                    : `ใช้ไปแล้ว ${a.percent.toFixed(0)}% (เหลือ ${formatTHB(a.remaining)})`}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Budget Cards */}
        {monthBudgets.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center">
            <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Target className="w-7 h-7" />
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              ยังไม่ได้ตั้งงบประมาณสำหรับ{formatThaiMonth(month)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-5">
              ตั้งงบประมาณรวมรายเดือน หรือแยกตามหมวดหมู่ เช่น ค่าอาหาร ค่าเดินทาง เพื่อให้ระบบช่วยแจ้งเตือน
            </p>
            <button
              type="button"
              onClick={() => openCreate("")}
              className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              + ตั้งงบประมาณเดือนนี้
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {monthBudgets.map((b) => {
              const barColor =
                b.status === "exceeded"
                  ? "#E11D48"
                  : b.status === "warning"
                  ? "#F59E0B"
                  : b.category?.color || "#2563EB";
              return (
                <div
                  key={b.id}
                  className={`rounded-3xl bg-white dark:bg-slate-900 border p-5 space-y-4 ${
                    b.status === "exceeded"
                      ? "border-rose-300 dark:border-rose-700"
                      : b.status === "warning"
                      ? "border-amber-300 dark:border-amber-700"
                      : "border-slate-200/80 dark:border-slate-800"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: b.category?.color || "#2563EB" }}
                      >
                        {b.category ? (
                          <IconGlyph name={b.category.icon} className="w-5 h-5" />
                        ) : (
                          <Target className="w-5 h-5" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {b.category ? b.category.name : "งบประมาณรวมทั้งเดือน"}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {b.status === "exceeded" ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              เกินงบประมาณ!
                            </span>
                          ) : b.status === "warning" ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              ใกล้เต็มงบ ({b.percent.toFixed(0)}%)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              อยู่ในงบ ({b.percent.toFixed(0)}%)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openCreate(b.category_id ?? "")}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-xs font-semibold"
                      >
                        แก้ไข
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeletingBudget({
                            id: b.id,
                            label: b.category ? b.category.name : "งบประมาณรวมทั้งเดือน",
                            amount: b.amount,
                          })
                        }
                        aria-label="ลบงบประมาณ"
                        className="p-2 rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-2">
                    <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, b.percent)}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs pt-1">
                      <div>
                        <p className="text-slate-400 text-[11px]">งบที่ตั้งไว้</p>
                        <p className="font-bold tabular-nums text-slate-900 dark:text-white">
                          {formatTHB(b.amount)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400 text-[11px]">ใช้ไปแล้ว</p>
                        <p className="font-bold tabular-nums text-rose-600 dark:text-rose-400">
                          {formatTHB(b.spent)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-slate-400 text-[11px]">
                          {b.remaining >= 0 ? "คงเหลือ" : "เกินงบ"}
                        </p>
                        <p
                          className={`font-bold tabular-nums ${
                            b.remaining >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {formatTHB(Math.abs(b.remaining))}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add/Edit Budget Modal */}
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
                ตั้งงบประมาณ • {formatThaiMonth(month)}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  ขอบเขตงบประมาณ
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="">งบประมาณรวมทั้งเดือน (ทุกหมวดหมู่)</option>
                  {expenseCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      เฉพาะหมวด: {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  วงเงินงบประมาณ (บาท) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="1"
                  placeholder="เช่น 15000"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  แจ้งเตือนล่วงหน้าเมื่อใช้ถึง ({threshold}%)
                </label>
                <input
                  type="range"
                  min="50"
                  max="100"
                  step="5"
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  className="w-full accent-blue-600"
                />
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
                <span>บันทึกงบประมาณ</span>
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deletingBudget)}
        title="ยืนยันการลบงบประมาณ?"
        description={
          deletingBudget
            ? `ต้องการลบงบประมาณ “${deletingBudget.label}” วงเงิน ${formatTHB(deletingBudget.amount)} ของเดือน${formatThaiMonth(month)} หรือไม่?`
            : ""
        }
        warning="รายการธุรกรรมรายจ่ายของคุณจะยังคงอยู่ตามปกติ แต่การแจ้งเตือนงบนี้จะถูกนำออก"
        confirmLabel="ลบงบประมาณ"
        loading={deleting}
        onConfirm={confirmDeleteBudget}
        onCancel={() => setDeletingBudget(null)}
      />
    </AppShell>
  );
}
