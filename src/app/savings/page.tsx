"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Edit3,
  Loader2,
  PiggyBank,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { apiRequest, useFinance } from "@/components/FinanceProvider";
import { COLOR_PALETTE } from "@/lib/constants";
import { formatTHB, formatThaiDate, getTodayISO } from "@/lib/format";
import type { SavingsGoal, SavingsTransaction, SavingsTxType } from "@/types/finance";

export default function SavingsPage() {
  const {
    accounts,
    savingsGoals,
    savingsTransactions,
    accountMap,
    refresh,
    notify,
  } = useFinance();

  // Goal modal state
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [goalName, setGoalName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [linkedAccountId, setLinkedAccountId] = useState("");
  const [goalColor, setGoalColor] = useState("#059669");
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalError, setGoalError] = useState<string | null>(null);

  // Deposit/Withdraw modal state
  const [txGoal, setTxGoal] = useState<SavingsGoal | null>(null);
  const [txType, setTxType] = useState<SavingsTxType>("deposit");
  const [txAmount, setTxAmount] = useState("");
  const [txAccountId, setTxAccountId] = useState("");
  const [txDate, setTxDate] = useState(getTodayISO());
  const [txNote, setTxNote] = useState("");
  const [savingTx, setSavingTx] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  // Delete confirmation modal state
  const [deletingGoal, setDeletingGoal] = useState<SavingsGoal | null>(null);
  const [deletingTx, setDeletingTx] = useState<SavingsTransaction | null>(null);
  const [deleting, setDeleting] = useState(false);

  const goalMap = useMemo(
    () => new Map(savingsGoals.map((g) => [g.id, g])),
    [savingsGoals]
  );

  const summary = useMemo(() => {
    const totalSaved = savingsGoals.reduce((s, g) => s + g.current_amount, 0);
    const totalTarget = savingsGoals.reduce((s, g) => s + g.target_amount, 0);
    const overallPct = totalTarget > 0 ? Math.min(100, (totalSaved / totalTarget) * 100) : 0;
    return { totalSaved, totalTarget, overallPct };
  }, [savingsGoals]);

  const openCreateGoal = () => {
    setEditingGoal(null);
    setGoalName("");
    setTargetAmount("");
    setTargetDate("");
    setLinkedAccountId("");
    setGoalColor("#059669");
    setGoalError(null);
    setGoalModalOpen(true);
  };

  const openEditGoal = (g: SavingsGoal) => {
    setEditingGoal(g);
    setGoalName(g.name);
    setTargetAmount(String(g.target_amount));
    setTargetDate(g.target_date ?? "");
    setLinkedAccountId(g.linked_account_id ?? "");
    setGoalColor(g.color);
    setGoalError(null);
    setGoalModalOpen(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingGoal) return;
    setGoalError(null);
    const num = Number(targetAmount);
    if (!goalName.trim()) {
      setGoalError("กรุณากรอกชื่อเป้าหมายการออม");
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      setGoalError("กรุณาระบุจำนวนเงินเป้าหมายมากกว่า 0 บาท");
      return;
    }

    setSavingGoal(true);
    try {
      const payload = {
        name: goalName.trim(),
        target_amount: num,
        target_date: targetDate || null,
        linked_account_id: linkedAccountId || null,
        icon: "piggy-bank",
        color: goalColor,
      };
      if (editingGoal) {
        await apiRequest(`/api/savings/goals/${editingGoal.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        notify("แก้ไขเป้าหมายการออมเรียบร้อยแล้ว");
      } else {
        await apiRequest("/api/savings/goals", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        notify("สร้างเป้าหมายการออมเรียบร้อยแล้ว");
      }
      setGoalModalOpen(false);
      await refresh(true);
    } catch (err) {
      setGoalError(err instanceof Error ? err.message : "บันทึกเป้าหมายไม่สำเร็จ");
    } finally {
      setSavingGoal(false);
    }
  };

  const confirmDeleteGoal = async () => {
    if (!deletingGoal || deleting) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/savings/goals/${deletingGoal.id}`, { method: "DELETE" });
      notify("ลบเป้าหมายการออมเรียบร้อยแล้ว");
      setDeletingGoal(null);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ลบเป้าหมายไม่สำเร็จ", "error");
    } finally {
      setDeleting(false);
    }
  };

  const openSavingsTxModal = (g: SavingsGoal, type: SavingsTxType) => {
    setTxGoal(g);
    setTxType(type);
    setTxAmount("");
    setTxAccountId(g.linked_account_id ?? "");
    setTxDate(getTodayISO());
    setTxNote("");
    setTxError(null);
  };

  const handleSaveSavingsTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txGoal || savingTx) return;
    setTxError(null);

    const num = Number(txAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setTxError("กรุณาระบุจำนวนเงินมากกว่า 0 บาท");
      return;
    }

    setSavingTx(true);
    try {
      await apiRequest("/api/savings/transactions", {
        method: "POST",
        body: JSON.stringify({
          goal_id: txGoal.id,
          account_id: txAccountId || null,
          amount: num,
          type: txType,
          transaction_date: txDate,
          note: txNote.trim(),
        }),
      });
      notify(txType === "deposit" ? "บันทึกเงินออมเรียบร้อยแล้ว" : "บันทึกการถอนเงินออมเรียบร้อยแล้ว");
      setTxGoal(null);
      await refresh(true);
    } catch (err) {
      setTxError(err instanceof Error ? err.message : "บันทึกรายการออมไม่สำเร็จ");
    } finally {
      setSavingTx(false);
    }
  };

  const confirmDeleteSavingsTx = async () => {
    if (!deletingTx || deleting) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/savings/transactions/${deletingTx.id}`, { method: "DELETE" });
      notify("ลบประวัติการออมและปรับยอดเรียบร้อยแล้ว");
      setDeletingTx(null);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ลบรายการไม่สำเร็จ", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell
      title="เงินออม"
      subtitle="สร้างเป้าหมายการออม ติดตามความคืบหน้า และบันทึกประวัติการออมอย่างต่อเนื่อง"
      headerAction={
        <button
          type="button"
          onClick={openCreateGoal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>สร้างเป้าหมาย</span>
        </button>
      }
    >
      <div className="space-y-6">
        {/* Overall Savings Banner */}
        <section className="rounded-3xl bg-gradient-to-r from-emerald-600 to-blue-600 p-6 text-white shadow-lg shadow-emerald-600/20">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs sm:text-sm text-emerald-100 font-medium">
                ยอดเงินออมตามเป้าหมายทั้งหมด ({savingsGoals.length} เป้าหมาย)
              </p>
              <p className="text-3xl sm:text-4xl font-bold tabular-nums mt-1.5">
                {formatTHB(summary.totalSaved)}
              </p>
              <p className="text-xs text-emerald-100/90 mt-1.5 tabular-nums">
                เป้าหมายรวม {formatTHB(summary.totalTarget)} • สำเร็จแล้ว{" "}
                {summary.overallPct.toFixed(1)}%
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateGoal}
              className="px-4 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-sm text-xs sm:text-sm font-semibold self-start sm:self-auto"
            >
              + เพิ่มเป้าหมายใหม่
            </button>
          </div>
          <div className="h-2.5 rounded-full bg-white/20 mt-5 overflow-hidden">
            <div
              className="h-full rounded-full bg-white transition-all duration-500"
              style={{ width: `${summary.overallPct}%` }}
            />
          </div>
        </section>

        {/* Goals Grid */}
        {savingsGoals.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center">
            <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <PiggyBank className="w-7 h-7" />
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              ยังไม่มีเป้าหมายการออม
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-5">
              ตั้งเป้าหมายเช่น เงินสำรองฉุกเฉิน ทริปท่องเที่ยว หรือซื้ออุปกรณ์ใหม่ เพื่อติดตามความสำเร็จ
            </p>
            <button
              type="button"
              onClick={openCreateGoal}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
            >
              + สร้างเป้าหมายแรก
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {savingsGoals.map((g) => {
              const pct = g.target_amount > 0 ? Math.min(100, (g.current_amount / g.target_amount) * 100) : 0;
              const remaining = Math.max(0, g.target_amount - g.current_amount);
              const done = pct >= 100;
              return (
                <div
                  key={g.id}
                  className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: g.color }}
                      >
                        <PiggyBank className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {g.name}
                          </h3>
                          {done && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          )}
                        </div>
                        {g.target_date && (
                          <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Calendar className="w-3 h-3" />
                            เป้าหมาย {formatThaiDate(g.target_date)}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditGoal(g)}
                        aria-label="แก้ไขเป้าหมาย"
                        className="p-2 rounded-xl text-slate-400 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-500/15"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingGoal(g)}
                        aria-label="ลบเป้าหมาย"
                        className="p-2 rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between">
                      <span className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatTHB(g.current_amount)}
                      </span>
                      <span className="text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        {pct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${pct}%`, backgroundColor: g.color }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>เป้าหมาย {formatTHB(g.target_amount)}</span>
                      <span>
                        {done ? "บรรลุเป้าหมายแล้ว!" : `ขาดอีก ${formatTHB(remaining)}`}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openSavingsTxModal(g, "deposit")}
                      className="min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <ArrowDownLeft className="w-4 h-4" />
                      ออมเพิ่ม
                    </button>
                    <button
                      type="button"
                      onClick={() => openSavingsTxModal(g, "withdraw")}
                      className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
                    >
                      <ArrowUpRight className="w-4 h-4" />
                      ถอนออก
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Savings History */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-4">
            ประวัติการออม ({savingsTransactions.length})
          </h2>
          {savingsTransactions.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500 py-6 text-center">
              ยังไม่มีประวัติการบันทึกเงินออม
            </p>
          ) : (
            <div className="max-h-[380px] overflow-y-auto custom-scrollbar pr-2 divide-y divide-slate-100 dark:divide-slate-800">
              {savingsTransactions.map((tx) => {
                const goal = goalMap.get(tx.goal_id);
                const acc = tx.account_id ? accountMap.get(tx.account_id) : null;
                return (
                  <div
                    key={tx.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {goal?.name || "เป้าหมายการออม"} •{" "}
                        {tx.type === "deposit" ? "ฝากออม" : "ถอนเงินออม"}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {formatThaiDate(tx.transaction_date)}
                        {acc ? ` • บัญชี: ${acc.name}` : ""}
                        {tx.note ? ` • ${tx.note}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-sm font-bold tabular-nums ${
                          tx.type === "deposit"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {tx.type === "deposit" ? "+" : "-"}
                        {formatTHB(tx.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDeletingTx(tx)}
                        aria-label="ลบประวัติการออม"
                        className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Create / Edit Goal Modal */}
      {goalModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setGoalModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {editingGoal ? "แก้ไขเป้าหมายการออม" : "สร้างเป้าหมายการออมใหม่"}
              </h2>
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveGoal} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  ชื่อเป้าหมาย *
                </label>
                <input
                  type="text"
                  value={goalName}
                  onChange={(e) => setGoalName(e.target.value)}
                  placeholder="เช่น เงินสำรองฉุกเฉิน 6 เดือน, เที่ยวญี่ปุ่น"
                  maxLength={100}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    จำนวนเงินเป้าหมาย (บาท) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="1"
                    value={targetAmount}
                    onChange={(e) => setTargetAmount(e.target.value)}
                    placeholder="50000"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    วันที่เป้าหมาย (ไม่บังคับ)
                  </label>
                  <input
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              {accounts.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    บัญชีที่ผูกไว้ (ไม่บังคับ)
                  </label>
                  <select
                    value={linkedAccountId}
                    onChange={(e) => setLinkedAccountId(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="">ไม่ผูกกับบัญชี</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatTHB(a.balance)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  สีประจำเป้าหมาย
                </label>
                <div className="flex flex-wrap gap-2">
                  {COLOR_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setGoalColor(c)}
                      className={`w-8 h-8 rounded-full ${
                        goalColor === c ? "ring-2 ring-offset-2 ring-emerald-600 scale-110" : ""
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              {goalError && <p className="text-xs text-rose-600 font-medium">{goalError}</p>}

              <button
                type="submit"
                disabled={savingGoal}
                className="w-full min-h-[46px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                {savingGoal && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{editingGoal ? "บันทึกการแก้ไข" : "สร้างเป้าหมาย"}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Deposit / Withdraw Savings Modal */}
      {txGoal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setTxGoal(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {txType === "deposit" ? "บันทึกเงินออม" : "ถอนเงินออม"} • {txGoal.name}
              </h2>
              <button
                type="button"
                onClick={() => setTxGoal(null)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSavingsTx} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  จำนวนเงิน (บาท) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="1"
                  placeholder="1000"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-lg font-bold tabular-nums"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  วันที่ *
                </label>
                <input
                  type="date"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  required
                />
              </div>

              {accounts.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    {txType === "deposit"
                      ? "หักจากบัญชี (ไม่บังคับ)"
                      : "โอนคืนเข้าบัญชี (ไม่บังคับ)"}
                  </label>
                  <select
                    value={txAccountId}
                    onChange={(e) => setTxAccountId(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="">ไม่ปรับยอดบัญชีอื่น (บันทึกเฉพาะยอดออม)</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatTHB(a.balance)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  หมายเหตุ
                </label>
                <input
                  type="text"
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  placeholder="เช่น ออมรายเดือนจากเงินเดือน"
                  maxLength={300}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              {txError && <p className="text-xs text-rose-600 font-medium">{txError}</p>}

              <button
                type="submit"
                disabled={savingTx}
                className={`w-full min-h-[46px] rounded-2xl text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 ${
                  txType === "deposit"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-blue-600 hover:bg-blue-700"
                }`}
              >
                {savingTx && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{txType === "deposit" ? "ยืนยันบันทึกเงินออม" : "ยืนยันถอนเงินออม"}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deletingGoal)}
        title="ยืนยันการลบเป้าหมายการออม?"
        description={
          deletingGoal
            ? `ต้องการลบเป้าหมาย “${deletingGoal.name}” (ออมแล้ว ${formatTHB(deletingGoal.current_amount)} / ${formatTHB(deletingGoal.target_amount)}) หรือไม่?`
            : ""
        }
        warning="ประวัติการออมทั้งหมดที่ผูกกับเป้าหมายนี้จะถูกลบไปด้วย และไม่สามารถกู้คืนได้"
        confirmLabel="ลบเป้าหมาย"
        loading={deleting}
        onConfirm={confirmDeleteGoal}
        onCancel={() => setDeletingGoal(null)}
      />

      <ConfirmDeleteModal
        open={Boolean(deletingTx)}
        title="ยืนยันการลบประวัติการออม?"
        description={
          deletingTx
            ? `ต้องการลบรายการ${deletingTx.type === "deposit" ? "ฝากออม" : "ถอนเงินออม"} จำนวน ${formatTHB(deletingTx.amount)} วันที่ ${formatThaiDate(deletingTx.transaction_date)} หรือไม่?`
            : ""
        }
        warning="ยอดเงินในเป้าหมายการออมและบัญชีที่เกี่ยวข้องจะถูกคำนวณคืนอัตโนมัติ"
        confirmLabel="ลบรายการ"
        loading={deleting}
        onConfirm={confirmDeleteSavingsTx}
        onCancel={() => setDeletingTx(null)}
      />
    </AppShell>
  );
}
