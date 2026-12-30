"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, CreditCard, Edit3, Plus, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { apiRequest, useFinance } from "@/components/FinanceProvider";
import {
  computeDebtExpenseSync,
  getDebtTitleCandidates,
  type SyncedDebtTxEntry,
} from "@/lib/debt-sync";
import { formatTHB, formatThaiDate, getTodayISO, roundMoney } from "@/lib/format";
import type { Debt, DebtPayment, DebtType } from "@/types/finance";

const DEBT_TYPE_META: Record<DebtType, { label: string; color: string }> = {
  credit_card: { label: "บัตรเครดิต", color: "#E11D48" },
  installment: { label: "ผ่อนสินค้า / รถ / บ้าน", color: "#2563EB" },
  loan: { label: "สินเชื่อ / เงินกู้", color: "#7C3AED" },
  personal: { label: "ยืมบุคคล", color: "#D97706" },
  other: { label: "หนี้สินอื่น ๆ", color: "#475569" },
};

type CombinedPayment =
  | (DebtPayment & { source: "manual" })
  | SyncedDebtTxEntry;

export default function DebtsPage() {
  const {
    debts,
    debtPayments,
    accounts,
    transactions,
    titlePresets,
    accountMap,
    categoryMap,
    refresh,
    notify,
  } = useFinance();

  const [filter, setFilter] = useState<"all" | "active" | "paid_off">("all");

  // Debt create/edit modal
  const [debtModalOpen, setDebtModalOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<DebtType>("credit_card");
  const [creditor, setCreditor] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [paidAmount, setPaidAmount] = useState("0");
  const [dueDate, setDueDate] = useState("");
  const [interestRate, setInterestRate] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  // Payment modal
  const [payDebtTarget, setPayDebtTarget] = useState<Debt | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(getTodayISO());
  const [payAccountId, setPayAccountId] = useState("");
  const [payNote, setPayNote] = useState("");

  // Delete confirmation modals
  const [deleteDebtTarget, setDeleteDebtTarget] = useState<Debt | null>(null);
  const [deletePaymentTarget, setDeletePaymentTarget] = useState<DebtPayment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const debtSync = useMemo(
    () => computeDebtExpenseSync(debts, transactions, categoryMap),
    [debts, transactions, categoryMap]
  );

  const titleCandidates = useMemo(
    () => getDebtTitleCandidates(transactions, titlePresets, categoryMap),
    [transactions, titlePresets, categoryMap]
  );

  const applyTitleCandidate = (title: string, personName?: string) => {
    setName(title);
    if (personName && !creditor.trim()) {
      setCreditor(personName);
    }
  };

  const existingPeople = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((t) => {
      if (t.person_name?.trim()) set.add(t.person_name.trim());
    });
    titlePresets.forEach((p) => {
      if (p.person_name?.trim()) set.add(p.person_name.trim());
    });
    debts.forEach((d) => {
      if (d.creditor?.trim()) set.add(d.creditor.trim());
    });
    return Array.from(set);
  }, [transactions, titlePresets, debts]);

  const debtMap = useMemo(() => new Map(debts.map((d) => [d.id, d])), [debts]);

  const enrichedDebts = useMemo(() => {
    return debts.map((d) => {
      const bucket = debtSync.byDebtId.get(d.id);
      const txPaid = bucket?.txPaid ?? 0;
      const matchedCount = bucket?.matchedTxs.length ?? 0;
      const effectivePaid = roundMoney(d.paid_amount + txPaid);
      const remaining = Math.max(0, roundMoney(d.total_amount - effectivePaid));
      const pct = d.total_amount > 0 ? Math.min(100, (effectivePaid / d.total_amount) * 100) : 0;
      const isPaidOff = remaining <= 0.009;
      return {
        debt: d,
        txPaid,
        matchedCount,
        effectivePaid,
        remaining,
        pct,
        isPaidOff,
      };
    });
  }, [debts, debtSync]);

  const summary = useMemo(() => {
    const total = roundMoney(enrichedDebts.reduce((s, x) => s + x.debt.total_amount, 0));
    const paid = roundMoney(enrichedDebts.reduce((s, x) => s + x.effectivePaid, 0));
    const syncedTxPaid = roundMoney(enrichedDebts.reduce((s, x) => s + x.txPaid, 0));
    const remaining = roundMoney(enrichedDebts.reduce((s, x) => s + x.remaining, 0));
    const pct = total > 0 ? Math.min(100, (paid / total) * 100) : 0;
    const activeCount = enrichedDebts.filter((x) => !x.isPaidOff).length;
    return {
      total,
      paid,
      syncedTxPaid,
      syncedCount: debtSync.matchedAll.length,
      remaining,
      pct,
      activeCount,
      paidOffCount: enrichedDebts.length - activeCount,
    };
  }, [enrichedDebts, debtSync.matchedAll.length]);

  const visibleDebts = useMemo(() => {
    return enrichedDebts.filter((x) => {
      if (filter === "active") return !x.isPaidOff;
      if (filter === "paid_off") return x.isPaidOff;
      return true;
    });
  }, [enrichedDebts, filter]);

  const combinedPayments = useMemo<CombinedPayment[]>(() => {
    const manual: CombinedPayment[] = debtPayments.map((p) => ({ ...p, source: "manual" }));
    return [...manual, ...debtSync.matchedAll].sort(
      (a, b) =>
        b.payment_date.localeCompare(a.payment_date) ||
        b.created_at.localeCompare(a.created_at)
    );
  }, [debtPayments, debtSync.matchedAll]);

  const openCreateDebt = () => {
    setEditingDebt(null);
    setName("");
    setType("credit_card");
    setCreditor("");
    setTotalAmount("");
    setPaidAmount("0");
    setDueDate("");
    setInterestRate("");
    setNote("");
    setDebtModalOpen(true);
  };

  const openEditDebt = (d: Debt) => {
    setEditingDebt(d);
    setName(d.name);
    setType(d.type);
    setCreditor(d.creditor || "");
    setTotalAmount(String(d.total_amount));
    setPaidAmount(String(d.paid_amount));
    setDueDate(d.due_date || "");
    setInterestRate(d.interest_rate != null ? String(d.interest_rate) : "");
    setNote(d.note || "");
    setDebtModalOpen(true);
  };

  const handleSaveDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = Number(totalAmount);
    const paid = Number(paidAmount || 0);
    if (!name.trim() || !Number.isFinite(total) || total <= 0) {
      notify("กรุณากรอกชื่อหนี้และยอดหนี้มากกว่า 0", "error");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        type,
        creditor: creditor.trim(),
        total_amount: total,
        paid_amount: Number.isFinite(paid) && paid >= 0 ? paid : 0,
        due_date: dueDate || null,
        interest_rate:
          interestRate !== "" && Number.isFinite(Number(interestRate))
            ? Number(interestRate)
            : null,
        note: note.trim(),
      };
      if (editingDebt) {
        await apiRequest(`/api/debts/${editingDebt.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        notify("แก้ไขรายการหนี้สินเรียบร้อยแล้ว");
      } else {
        await apiRequest("/api/debts", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        notify("เพิ่มรายการหนี้สินเรียบร้อยแล้ว");
      }
      setDebtModalOpen(false);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "บันทึกรายการหนี้สินไม่สำเร็จ", "error");
    } finally {
      setSaving(false);
    }
  };

  const openPayModal = (d: Debt) => {
    setPayDebtTarget(d);
    setPayAmount("");
    setPayDate(getTodayISO());
    setPayAccountId("");
    setPayNote("");
  };

  const handlePayDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payDebtTarget) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      notify("กรุณาระบุจำนวนเงินมากกว่า 0", "error");
      return;
    }
    setSaving(true);
    try {
      await apiRequest("/api/debts/payments", {
        method: "POST",
        body: JSON.stringify({
          debt_id: payDebtTarget.id,
          account_id: payAccountId || null,
          amount: amt,
          payment_date: payDate,
          note: payNote.trim(),
        }),
      });
      const txPaid = debtSync.byDebtId.get(payDebtTarget.id)?.txPaid ?? 0;
      const nextRem = Math.max(
        0,
        roundMoney(payDebtTarget.total_amount - (payDebtTarget.paid_amount + txPaid + amt))
      );
      setPayDebtTarget(null);
      await refresh(true);
      notify(
        nextRem <= 0.009
          ? `ยินดีด้วย! ปิดหนี้ “${payDebtTarget.name}” เรียบร้อยแล้ว`
          : `บันทึกจ่ายหนี้ ${formatTHB(amt)} แล้ว (คงเหลือ ${formatTHB(nextRem)})`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "บันทึกการจ่ายหนี้ไม่สำเร็จ", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteDebt = async () => {
    if (!deleteDebtTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/debts/${deleteDebtTarget.id}`, { method: "DELETE" });
      notify(`ลบรายการหนี้สิน “${deleteDebtTarget.name}” แล้ว`);
      setDeleteDebtTarget(null);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ลบรายการหนี้สินไม่สำเร็จ", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmDeletePayment = async () => {
    if (!deletePaymentTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/debts/payments/${deletePaymentTarget.id}`, { method: "DELETE" });
      notify("ลบประวัติการจ่ายหนี้และปรับยอดคืนแล้ว");
      setDeletePaymentTarget(null);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ลบประวัติการจ่ายหนี้ไม่สำเร็จ", "error");
    } finally {
      setDeleting(false);
    }
  };

  const payRemaining = payDebtTarget
    ? Math.max(
        0,
        roundMoney(
          payDebtTarget.total_amount -
            (payDebtTarget.paid_amount + (debtSync.byDebtId.get(payDebtTarget.id)?.txPaid ?? 0))
        )
      )
    : 0;

  const editingDebtTxPaid = editingDebt
    ? debtSync.byDebtId.get(editingDebt.id)?.txPaid ?? 0
    : 0;

  const deleteDebtRemaining = deleteDebtTarget
    ? Math.max(
        0,
        roundMoney(
          deleteDebtTarget.total_amount -
            (deleteDebtTarget.paid_amount +
              (debtSync.byDebtId.get(deleteDebtTarget.id)?.txPaid ?? 0))
        )
      )
    : 0;

  return (
    <AppShell
      title="หนี้สิน"
      subtitle="ติดตามยอดหนี้ทั้งหมด ยอดที่จ่ายไปแล้ว และยอดคงเหลือ (ซิงก์จากรายจ่ายหมวดหนี้สินอัตโนมัติ)"
      headerAction={
        <button
          type="button"
          onClick={openCreateDebt}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>เพิ่มหนี้สิน</span>
        </button>
      }
    >
      <div className="space-y-5">
        {/* Hero Debt Summary */}
        <div className="rounded-3xl bg-gradient-to-br from-rose-600 via-rose-600 to-amber-600 p-6 text-white shadow-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-rose-100">
                ยอดหนี้คงเหลือทั้งหมด ({summary.activeCount} รายการกำลังผ่อน
                {summary.paidOffCount > 0 ? ` • ปิดแล้ว ${summary.paidOffCount}` : ""})
              </p>
              <p className="text-3xl sm:text-4xl font-bold tabular-nums mt-1">
                {formatTHB(summary.remaining)}
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateDebt}
              className="px-4 py-2.5 rounded-xl bg-white/20 hover:bg-white/30 text-xs font-semibold self-start sm:self-auto"
            >
              + เพิ่มรายการหนี้สิน
            </button>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-rose-100 mb-1.5">
              <span>ความคืบหน้าการปลดหนี้รวม</span>
              <span className="font-bold tabular-nums">{summary.pct.toFixed(1)}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-300 transition-all"
                style={{ width: `${summary.pct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 mt-4">
            <div className="rounded-2xl bg-white/15 px-3 py-2.5">
              <p className="text-[11px] text-rose-100">หนี้ตั้งต้นทั้งหมด</p>
              <p className="text-sm sm:text-base font-bold tabular-nums mt-0.5">
                {formatTHB(summary.total)}
              </p>
            </div>
            <div className="rounded-2xl bg-white/15 px-3 py-2.5">
              <p className="text-[11px] text-rose-100">จ่ายไปแล้ว</p>
              <p className="text-sm sm:text-base font-bold tabular-nums text-emerald-200 mt-0.5">
                {formatTHB(summary.paid)}
              </p>
            </div>
            <div className="rounded-2xl bg-white/15 px-3 py-2.5">
              <p className="text-[11px] text-rose-100">คงเหลือ</p>
              <p className="text-sm sm:text-base font-bold tabular-nums mt-0.5">
                {formatTHB(summary.remaining)}
              </p>
            </div>
          </div>

          {summary.syncedCount > 0 ? (
            <div className="mt-3 rounded-2xl bg-white/15 px-3.5 py-2 text-[11px] text-rose-50 flex items-center justify-between gap-2">
              <span>
                ดึงยอดอัตโนมัติจากรายจ่ายหมวด “หนี้สิน” แล้ว {summary.syncedCount} รายการ
              </span>
              <span className="font-bold tabular-nums text-emerald-200 shrink-0">
                {formatTHB(summary.syncedTxPaid)}
              </span>
            </div>
          ) : (
            <p className="mt-3 text-[11px] text-rose-100/90">
              เคล็ดลับ: เมื่อบันทึกรายจ่ายในหมวด “หนี้สิน” ที่มีชื่อรายการตรงกับชื่อหนี้สินด้านล่าง ระบบจะดึงยอดมาหักหนี้ให้อัตโนมัติทันที
            </p>
          )}
        </div>

        {/* Filter Tabs */}
        {debts.length > 0 && (
          <div className="inline-flex gap-1 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800">
            {(
              [
                ["all", `ทั้งหมด (${debts.length})`],
                ["active", `กำลังผ่อน (${summary.activeCount})`],
                ["paid_off", `ปิดหนี้แล้ว (${summary.paidOffCount})`],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  filter === k
                    ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        )}

        {/* Debt Cards */}
        {visibleDebts.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center">
            <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 flex items-center justify-center">
              <CreditCard className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-900 dark:text-white mb-1">
              {debts.length === 0 ? "ยังไม่มีรายการหนี้สิน" : "ไม่มีรายการในหมวดนี้"}
            </p>
            <p className="text-xs text-slate-500 mb-4 max-w-sm mx-auto">
              เพิ่มรายการหนี้สิน เช่น บัตรเครดิต ผ่อนรถ สินเชื่อ หรือยืมบุคคล เพื่อติดตามยอดจ่ายแล้วและยอดคงเหลือ
            </p>
            {debts.length === 0 && (
              <button
                type="button"
                onClick={openCreateDebt}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                + เพิ่มหนี้สินรายการแรก
              </button>
            )}
          </div>
        ) : (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            {/* Desktop / Tablet Unified Compact Table */}
            <div className="hidden md:block max-h-[540px] overflow-auto custom-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-50/95 dark:bg-slate-800/95 backdrop-blur-xs border-b border-slate-200/80 dark:border-slate-700 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 pl-4 pr-3">รายการหนี้สิน</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">ความคืบหน้า</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">หนี้ทั้งหมด</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">จ่ายแล้ว</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">คงเหลือ</th>
                    <th className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {visibleDebts.map(
                    ({ debt: d, txPaid, matchedCount, effectivePaid, remaining, pct, isPaidOff }) => {
                      const meta = DEBT_TYPE_META[d.type] || DEBT_TYPE_META.other;
                      const subtitle = [
                        d.creditor ? `เจ้าหนี้: ${d.creditor}` : "",
                        d.due_date ? `ครบกำหนด: ${formatThaiDate(d.due_date)}` : "",
                        d.interest_rate != null ? `ดอกเบี้ย ${d.interest_rate}%` : "",
                      ]
                        .filter(Boolean)
                        .join(" • ");

                      return (
                        <tr
                          key={d.id}
                          className={`transition-colors ${
                            isPaidOff
                              ? "bg-emerald-50/25 dark:bg-emerald-950/15 hover:bg-emerald-50/45 dark:hover:bg-emerald-950/25"
                              : "hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                          }`}
                        >
                          <td className="py-2.5 pl-4 pr-3 align-middle max-w-[300px]">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className="text-sm font-semibold truncate text-slate-900 dark:text-white"
                              >
                                {d.name}
                              </span>
                              <span
                                className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold text-white whitespace-nowrap"
                                style={{ backgroundColor: meta.color }}
                              >
                                {meta.label}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${
                                  isPaidOff
                                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                                    : "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
                                }`}
                              >
                                {isPaidOff ? "ปิดหนี้แล้ว" : "กำลังผ่อน"}
                              </span>
                              {matchedCount > 0 && (
                                <span
                                  title={`ดึงจากรายจ่ายหมวดหนี้สินอัตโนมัติ ${formatTHB(txPaid)} (${matchedCount} รายการ)`}
                                  className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300 whitespace-nowrap"
                                >
                                  ซิงก์ {matchedCount} ครั้ง
                                </span>
                              )}
                            </div>
                            {(subtitle || d.note) && (
                              <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                                {[subtitle, d.note].filter(Boolean).join(" • ")}
                              </p>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                            <div className="w-28 space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-slate-400">คืนแล้ว</span>
                                <span
                                  className={`font-bold tabular-nums ${
                                    isPaidOff
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-blue-600 dark:text-blue-400"
                                  }`}
                                >
                                  {pct.toFixed(1)}%
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor: isPaidOff ? "#059669" : meta.color,
                                  }}
                                />
                              </div>
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-middle text-right whitespace-nowrap tabular-nums font-semibold text-slate-900 dark:text-white">
                            {formatTHB(d.total_amount)}
                          </td>

                          <td className="py-2.5 px-3 align-middle text-right whitespace-nowrap">
                            <span className="tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                              {formatTHB(effectivePaid)}
                            </span>
                            {txPaid > 0 && (
                              <p className="text-[10px] text-blue-600 dark:text-blue-400 tabular-nums">
                                ซิงก์ {formatTHB(txPaid)}
                              </p>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-middle text-right whitespace-nowrap">
                            <span
                              className={`text-sm font-bold tabular-nums ${
                                isPaidOff
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {formatTHB(remaining)}
                            </span>
                          </td>

                          <td className="py-2.5 pl-3 pr-4 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 justify-end">
                              {isPaidOff ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  ครบแล้ว
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openPayModal(d)}
                                  className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold transition-colors"
                                >
                                  + จ่ายหนี้
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditDebt(d)}
                                className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/15"
                                aria-label="แก้ไขหนี้สิน"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteDebtTarget(d)}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                                aria-label="ลบหนี้สิน"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Unified Compact List inside the Same Single Table Card */}
            <div className="md:hidden max-h-[540px] overflow-y-auto custom-scrollbar divide-y divide-slate-100 dark:divide-slate-800">
              {visibleDebts.map(
                ({ debt: d, txPaid, matchedCount, effectivePaid, remaining, pct, isPaidOff }) => {
                  const meta = DEBT_TYPE_META[d.type] || DEBT_TYPE_META.other;
                  const subtitle = [
                    d.creditor ? `เจ้าหนี้: ${d.creditor}` : "",
                    d.due_date ? `ครบกำหนด: ${formatThaiDate(d.due_date)}` : "",
                    d.interest_rate != null ? `ดอกเบี้ย ${d.interest_rate}%` : "",
                  ]
                    .filter(Boolean)
                    .join(" • ");

                  return (
                    <div
                      key={d.id}
                      className={`px-3.5 py-3 space-y-2 ${
                        isPaidOff ? "bg-emerald-50/25 dark:bg-emerald-950/15" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 flex-wrap">
                            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {d.name}
                            </p>
                            <span
                              className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold text-white"
                              style={{ backgroundColor: meta.color }}
                            >
                              {meta.label}
                            </span>
                            {matchedCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                                ซิงก์ {matchedCount}
                              </span>
                            )}
                          </div>
                          {(subtitle || d.note) && (
                            <p className="text-[11px] text-slate-400 truncate mt-0.5">
                              {[subtitle, d.note].filter(Boolean).join(" • ")}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[10px] text-slate-400">คงเหลือ</p>
                          <p
                            className={`text-sm font-bold tabular-nums ${
                              isPaidOff
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {formatTHB(remaining)}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          <span>
                            จ่ายแล้ว{" "}
                            <strong className="text-emerald-600 dark:text-emerald-400">
                              {formatTHB(effectivePaid)}
                            </strong>{" "}
                            / {formatTHB(d.total_amount)}
                            {txPaid > 0 ? ` (ซิงก์ ${formatTHB(txPaid)})` : ""}
                          </span>
                          <span className="font-bold text-blue-600 dark:text-blue-400">
                            {pct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: isPaidOff ? "#059669" : meta.color,
                            }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1.5">
                        {isPaidOff ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            ชำระครบแล้ว
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openPayModal(d)}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold"
                          >
                            + บันทึกจ่ายหนี้
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditDebt(d)}
                          className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/15"
                          aria-label="แก้ไขหนี้สิน"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteDebtTarget(d)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                          aria-label="ลบหนี้สิน"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                }
              )}
            </div>

            {/* Unified Table Footer Subtotal */}
            <div className="px-4 py-2.5 bg-slate-50/90 dark:bg-slate-800/70 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                แสดง {visibleDebts.length} รายการ
                {visibleDebts.length > 6 ? " (เลื่อนขึ้น–ลงในตารางได้)" : ""}
              </span>
              <div className="flex flex-wrap items-center gap-3 tabular-nums">
                <span className="text-slate-600 dark:text-slate-300">
                  หนี้รวม{" "}
                  <strong className="text-slate-900 dark:text-white">
                    {formatTHB(visibleDebts.reduce((s, x) => s + x.debt.total_amount, 0))}
                  </strong>
                </span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  จ่ายแล้ว{" "}
                  <strong>
                    {formatTHB(visibleDebts.reduce((s, x) => s + x.effectivePaid, 0))}
                  </strong>
                </span>
                <span className="text-rose-600 dark:text-rose-400">
                  คงเหลือ{" "}
                  <strong>
                    {formatTHB(visibleDebts.reduce((s, x) => s + x.remaining, 0))}
                  </strong>
                </span>
              </div>
            </div>
          </section>
        )}

        {/* Payment History (Manual + Auto-synced) */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
            ประวัติการจ่ายหนี้ ({combinedPayments.length})
          </h2>
          {combinedPayments.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6">ยังไม่มีประวัติการจ่ายหนี้</p>
          ) : (
            <div className="max-h-[380px] overflow-y-auto custom-scrollbar pr-2 divide-y divide-slate-100 dark:divide-slate-800">
              {combinedPayments.map((p) => {
                const d = debtMap.get(p.debt_id);
                const acc = p.account_id ? accountMap.get(p.account_id) : null;
                const isSynced = p.source === "transaction";
                return (
                  <div
                    key={p.id}
                    className="py-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                          {isSynced ? p.title : d?.name || "รายการหนี้ที่ถูกลบ"}
                        </p>
                        {isSynced && (
                          <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[10px] font-semibold">
                            ดึงจากรายจ่าย
                          </span>
                        )}
                      </div>
                      <p className="text-slate-500 truncate">
                        {formatThaiDate(p.payment_date)}
                        {acc ? ` • หักจาก ${acc.name}` : ""}
                        {isSynced && p.person_name ? ` • ${p.person_name}` : ""}
                        {p.note ? ` • ${p.note}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        จ่าย {formatTHB(p.amount)}
                      </span>
                      {isSynced ? (
                        <Link
                          href="/transactions"
                          className="px-2 py-1 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/15 font-semibold"
                        >
                          ดูรายการ
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeletePaymentTarget(p)}
                          className="px-2 py-1 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 font-semibold"
                        >
                          ลบ
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Debt Modal */}
      {debtModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setDebtModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingDebt ? "แก้ไขรายการหนี้สิน" : "เพิ่มรายการหนี้สินใหม่"}
              </h3>
              <button
                type="button"
                onClick={() => setDebtModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveDebt} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">ประเภทหนี้สิน</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as DebtType)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {(Object.entries(DEBT_TYPE_META) as [DebtType, { label: string }][]).map(
                    ([k, m]) => (
                      <option key={k} value={k}>
                        {m.label}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">ชื่อรายการหนี้สิน *</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    list="debt-expense-title-list"
                    required
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="พิมพ์เอง หรือเลือกจากรายจ่าย"
                    className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                  <datalist id="debt-expense-title-list">
                    {titleCandidates.allTitles.map((t) => (
                      <option key={t.title} value={t.title} />
                    ))}
                  </datalist>
                  {titleCandidates.allTitles.length > 0 && (
                    <select
                      aria-label="เลือกชื่อจากรายจ่ายที่มีอยู่แล้ว"
                      value=""
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) return;
                        const found = titleCandidates.allTitles.find((x) => x.title === val);
                        applyTitleCandidate(val, found?.person_name);
                      }}
                      className="max-w-[144px] min-h-[44px] px-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-xs font-semibold shrink-0"
                    >
                      <option value="">เลือกเดิม ({titleCandidates.allTitles.length})</option>
                      {titleCandidates.debtTitles.length > 0 && (
                        <optgroup label="หมวดหนี้สิน (ซิงก์อัตโนมัติ)">
                          {titleCandidates.debtTitles.map((t) => (
                            <option key={`d-${t.title}`} value={t.title}>
                              {t.title}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {titleCandidates.otherTitles.length > 0 && (
                        <optgroup label="รายจ่าย / รายการล่วงหน้าอื่น">
                          {titleCandidates.otherTitles.map((t) => (
                            <option key={`o-${t.title}`} value={t.title}>
                              {t.title}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  )}
                </div>
                {titleCandidates.allTitles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {titleCandidates.allTitles.slice(0, 8).map((t) => (
                      <button
                        key={t.title}
                        type="button"
                        onClick={() => applyTitleCandidate(t.title, t.person_name)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                          t.isDebtCat
                            ? "bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300"
                            : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        {t.title}
                        {t.isDebtCat ? " ★" : ""}
                      </button>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-slate-400 mt-1">
                  ตั้งชื่อให้ตรงกับรายจ่ายในหมวด “หนี้สิน” เพื่อดึงยอดจ่ายมาหักอัตโนมัติ
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  เจ้าหนี้ / ผู้ให้กู้ (ไม่บังคับ)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    list="debt-creditor-list"
                    maxLength={100}
                    value={creditor}
                    onChange={(e) => setCreditor(e.target.value)}
                    placeholder="เช่น ธนาคารกสิกรไทย, คุณแม่"
                    className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                  <datalist id="debt-creditor-list">
                    {existingPeople.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                  {existingPeople.length > 0 && (
                    <select
                      aria-label="เลือกจากรายชื่อเดิม"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) setCreditor(e.target.value);
                      }}
                      className="max-w-[130px] min-h-[44px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold shrink-0"
                    >
                      <option value="">เลือกเดิม ({existingPeople.length})</option>
                      {existingPeople.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold mb-1">ยอดหนี้ทั้งหมด (บาท) *</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    required
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-w-0 h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold mb-1">
                    จ่ายไปแล้วก่อนหน้า (บาท)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-w-0 h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                  />
                </div>
              </div>
              {editingDebtTxPaid > 0 && (
                <p className="text-[11px] text-blue-600 dark:text-blue-400">
                  มียอดที่ดึงอัตโนมัติจากรายจ่ายหมวดหนี้สินเพิ่มอีก {formatTHB(editingDebtTxPaid)}{" "}
                  (รวมในยอดจ่ายไปแล้วโดยอัตโนมัติ)
                </p>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold mb-1">วันครบกำหนดชำระ</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="block w-full max-w-full min-w-0 h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs appearance-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold mb-1">อัตราดอกเบี้ย % (ถ้ามี)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    max="100"
                    value={interestRate}
                    onChange={(e) => setInterestRate(e.target.value)}
                    placeholder="เช่น 5.5"
                    className="w-full min-w-0 h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">หมายเหตุ (ไม่บังคับ)</label>
                <input
                  type="text"
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="เช่น ผ่อน 24 งวด เดือนละ 3,500 บาท"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[46px] rounded-2xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                {saving
                  ? "กำลังบันทึก..."
                  : editingDebt
                  ? "บันทึกการแก้ไข"
                  : "บันทึกรายการหนี้สิน"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Record Debt Payment Modal */}
      {payDebtTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setPayDebtTarget(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                บันทึกจ่ายหนี้ • {payDebtTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setPayDebtTarget(null)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handlePayDebt} className="space-y-3.5">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-3 flex items-center justify-between text-xs">
                <span className="text-slate-500">ยอดหนี้คงเหลือ</span>
                <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                  {formatTHB(payRemaining)}
                </span>
              </div>
              <p className="text-[11px] text-blue-600 dark:text-blue-400 bg-blue-50/70 dark:bg-blue-500/10 rounded-xl px-3 py-2">
                หมายเหตุ: หากคุณบันทึกรายจ่ายในหมวด “หนี้สิน” ชื่อ “{payDebtTarget.name}” ไว้แล้ว ระบบจะดึงยอดมาหักให้เองโดยไม่ต้องบันทึกซ้ำในหน้านี้
              </p>
              <div>
                <label className="block text-xs font-semibold mb-1">จำนวนเงินที่จ่าย (บาท) *</label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-lg font-bold tabular-nums"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[500, 1000, 3000, 5000].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setPayAmount(String(v))}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold tabular-nums"
                    >
                      {v.toLocaleString()}
                    </button>
                  ))}
                  {payRemaining > 0 && (
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(payRemaining))}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold"
                    >
                      ปิดยอด ({formatTHB(payRemaining)})
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">วันที่จ่าย *</label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              {accounts.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    หักเงินจากบัญชี (ไม่บังคับ)
                  </label>
                  <select
                    value={payAccountId}
                    onChange={(e) => setPayAccountId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="">ไม่หักยอดจากบัญชี</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatTHB(a.balance)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold mb-1">หมายเหตุ (ไม่บังคับ)</label>
                <input
                  type="text"
                  maxLength={300}
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="เช่น งวดที่ 3, โอนผ่านแอปธนาคาร"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[46px] rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                {saving ? "กำลังบันทึก..." : "ยืนยันการจ่ายหนี้"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Delete Debt Confirm Popup */}
      <ConfirmDeleteModal
        open={Boolean(deleteDebtTarget)}
        title={deleteDebtTarget ? `ยืนยันการลบหนี้สิน “${deleteDebtTarget.name}”?` : ""}
        description={
          deleteDebtTarget
            ? `หนี้ทั้งหมด ${formatTHB(deleteDebtTarget.total_amount)} (คงเหลือ ${formatTHB(
                deleteDebtRemaining
              )}) ต้องการลบรายการนี้ใช่หรือไม่?`
            : ""
        }
        warning="ประวัติการจ่ายหนี้ที่บันทึกในหน้านี้จะถูกลบไปด้วย (รายการรายจ่ายในหน้าธุรกรรมจะยังคงอยู่ตามปกติ)"
        confirmLabel="ลบหนี้สิน"
        loading={deleting}
        onConfirm={handleConfirmDeleteDebt}
        onCancel={() => setDeleteDebtTarget(null)}
      />

      {/* Delete Payment Confirm Popup */}
      <ConfirmDeleteModal
        open={Boolean(deletePaymentTarget)}
        title="ยืนยันการลบประวัติการจ่ายหนี้?"
        description={
          deletePaymentTarget
            ? `ต้องการลบรายการจ่ายหนี้${
                debtMap.get(deletePaymentTarget.debt_id)?.name
                  ? ` “${debtMap.get(deletePaymentTarget.debt_id)?.name}”`
                  : ""
              } จำนวน ${formatTHB(deletePaymentTarget.amount)} (${formatThaiDate(
                deletePaymentTarget.payment_date
              )}) ใช่หรือไม่?`
            : ""
        }
        warning="ยอดหนี้คงเหลือและยอดเงินในบัญชีที่หักไปจะถูกคำนวณคืนอัตโนมัติ"
        confirmLabel="ลบประวัติการจ่าย"
        loading={deleting}
        onConfirm={handleConfirmDeletePayment}
        onCancel={() => setDeletePaymentTarget(null)}
      />
    </AppShell>
  );
}
