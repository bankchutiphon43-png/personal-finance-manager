"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { apiRequest, useFinance } from "@/components/FinanceProvider";
import {
  formatTHB,
  formatThaiDate,
  formatThaiMonth,
  getCurrentMonthISO,
  getTodayISO,
  roundMoney,
  shiftMonth,
} from "@/lib/format";
import { isDebtCategory } from "@/lib/debt-sync";
import type { MonthlyBill } from "@/types/finance";

interface BillCandidate {
  title: string;
  amount: number | null;
  category_id: string;
  person_name: string;
  source: "debt" | "preset" | "expense";
}

function getDueDateISO(month: string, dueDay: number | null): string | null {
  if (!month || !dueDay) return null;
  const [y, m] = month.split("-").map(Number);
  const maxDay = new Date(y, m, 0).getDate();
  const clamped = Math.min(Math.max(1, dueDay), maxDay);
  return `${month}-${String(clamped).padStart(2, "0")}`;
}

function getDueBadge(bill: MonthlyBill): { label: string; cls: string } {
  if (bill.is_paid) {
    return {
      label: bill.paid_date ? `จ่ายแล้ว ${formatThaiDate(bill.paid_date)}` : "จ่ายแล้ว",
      cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    };
  }
  const dueIso = getDueDateISO(bill.month, bill.due_day);
  if (!dueIso) {
    return {
      label: "ยังไม่ระบุวันครบกำหนด",
      cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
    };
  }
  const today = getTodayISO();
  const d1 = new Date(`${today}T00:00:00`).getTime();
  const d2 = new Date(`${dueIso}T00:00:00`).getTime();
  const diff = Math.round((d2 - d1) / 86400000);
  if (diff < 0) {
    return {
      label: `เลยกำหนด ${Math.abs(diff)} วัน (${formatThaiDate(dueIso)})`,
      cls: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    };
  }
  if (diff === 0) {
    return {
      label: `ครบกำหนดวันนี้ (${formatThaiDate(dueIso)})`,
      cls: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
    };
  }
  if (diff <= 5) {
    return {
      label: `อีก ${diff} วัน (${formatThaiDate(dueIso)})`,
      cls: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
    };
  }
  return {
    label: `ครบกำหนด ${formatThaiDate(dueIso)}`,
    cls: "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  };
}

function normKey(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

export default function BillsPage() {
  const {
    monthlyBills,
    accounts,
    categories,
    transactions,
    titlePresets,
    debts,
    accountMap,
    categoryMap,
    refresh,
    notify,
  } = useFinance();

  const currentMonth = getCurrentMonthISO();
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [filter, setFilter] = useState<"all" | "unpaid" | "paid">("all");

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MonthlyBill | null>(null);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [personName, setPersonName] = useState("");
  const [isRecurring, setIsRecurring] = useState(true);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Pay modal
  const [payTarget, setPayTarget] = useState<MonthlyBill | null>(null);
  const [paidAmount, setPaidAmount] = useState("");
  const [paidDate, setPaidDate] = useState(getTodayISO());
  const [recordTx, setRecordTx] = useState(true);
  const [payAccountId, setPayAccountId] = useState("");
  const [paySubmitting, setPaySubmitting] = useState(false);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<MonthlyBill | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [copying, setCopying] = useState(false);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === "expense"),
    [categories]
  );

  const existingPeople = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const push = (raw?: string | null) => {
      const clean = (raw || "").trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(clean);
    };
    monthlyBills.forEach((b) => push(b.person_name));
    transactions.forEach((t) => push(t.person_name));
    titlePresets.forEach((p) => push(p.person_name));
    debts.forEach((d) => push(d.creditor));
    return list;
  }, [monthlyBills, transactions, titlePresets, debts]);

  const billCandidates = useMemo<BillCandidate[]>(() => {
    const seen = new Set<string>();
    const list: BillCandidate[] = [];
    const debtCat = expenseCategories.find((c) => isDebtCategory(c));
    const add = (
      rawTitle: string,
      rawAmt: number | null | undefined,
      rawCat: string | null | undefined,
      rawPerson: string | null | undefined,
      source: BillCandidate["source"]
    ) => {
      const clean = (rawTitle || "").trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push({
        title: clean,
        amount: rawAmt && rawAmt > 0 ? roundMoney(rawAmt) : null,
        category_id: rawCat || "",
        person_name: (rawPerson || "").trim(),
        source,
      });
    };

    debts.forEach((d) => add(d.name, null, debtCat?.id || "", d.creditor, "debt"));
    titlePresets
      .filter((p) => p.type === "expense")
      .forEach((p) => add(p.title, p.default_amount, p.category_id, p.person_name, "preset"));
    transactions
      .filter((t) => t.type === "expense")
      .forEach((t) => add(t.title, t.amount, t.category_id, t.person_name, "expense"));

    return list;
  }, [debts, titlePresets, transactions, expenseCategories]);

  const monthBills = useMemo(() => {
    return monthlyBills
      .filter((b) => b.month === selectedMonth)
      .sort((a, b) => {
        if (a.is_paid !== b.is_paid) return a.is_paid ? 1 : -1;
        const da = a.due_day ?? 99;
        const db = b.due_day ?? 99;
        if (da !== db) return da - db;
        return a.title.localeCompare(b.title, "th");
      });
  }, [monthlyBills, selectedMonth]);

  const summary = useMemo(() => {
    const paidBills = monthBills.filter((b) => b.is_paid);
    const unpaidBills = monthBills.filter((b) => !b.is_paid);
    const totalDue = roundMoney(monthBills.reduce((s, b) => s + b.amount, 0));
    const paidTotal = roundMoney(
      paidBills.reduce((s, b) => s + (b.paid_amount ?? b.amount), 0)
    );
    const remainingTotal = roundMoney(unpaidBills.reduce((s, b) => s + b.amount, 0));
    const pct = totalDue > 0 ? Math.min(100, (paidTotal / totalDue) * 100) : 0;
    return {
      totalCount: monthBills.length,
      paidCount: paidBills.length,
      unpaidCount: unpaidBills.length,
      totalDue,
      paidTotal,
      remainingTotal,
      pct,
    };
  }, [monthBills]);

  const copyableRecurringCount = useMemo(() => {
    const prevMonth = shiftMonth(selectedMonth, -1);
    const existingKeys = new Set(monthBills.map((b) => normKey(b.title)));
    return monthlyBills.filter(
      (b) => b.month === prevMonth && b.is_recurring && !existingKeys.has(normKey(b.title))
    ).length;
  }, [monthlyBills, monthBills, selectedMonth]);

  const visibleBills = useMemo(() => {
    if (filter === "unpaid") return monthBills.filter((b) => !b.is_paid);
    if (filter === "paid") return monthBills.filter((b) => b.is_paid);
    return monthBills;
  }, [monthBills, filter]);

  const openCreateModal = () => {
    setEditing(null);
    setTitle("");
    setAmount("");
    setDueDay("");
    setCategoryId("");
    setPersonName("");
    setIsRecurring(true);
    setNote("");
    setModalOpen(true);
  };

  const openEditModal = (bill: MonthlyBill) => {
    setEditing(bill);
    setTitle(bill.title);
    setAmount(String(bill.amount));
    setDueDay(bill.due_day ? String(bill.due_day) : "");
    setCategoryId(bill.category_id || "");
    setPersonName(bill.person_name || "");
    setIsRecurring(bill.is_recurring);
    setNote(bill.note || "");
    setModalOpen(true);
  };

  const applyCandidate = (cand: BillCandidate) => {
    setTitle(cand.title);
    if (cand.amount && !amount) setAmount(String(cand.amount));
    if (cand.category_id) setCategoryId(cand.category_id);
    if (cand.person_name && !personName.trim()) setPersonName(cand.person_name);
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = Number(amount);
    if (!title.trim() || !Number.isFinite(numAmount) || numAmount <= 0) {
      notify("กรุณากรอกชื่อรายการและจำนวนเงินที่ต้องจ่ายให้ถูกต้อง", "error");
      return;
    }
    const parsedDay =
      dueDay.trim() !== "" && Number.isFinite(Number(dueDay))
        ? Math.min(31, Math.max(1, Math.trunc(Number(dueDay))))
        : null;

    setSubmitting(true);
    try {
      const payload = {
        month: editing?.month || selectedMonth,
        title: title.trim(),
        amount: roundMoney(numAmount),
        due_day: parsedDay,
        category_id: categoryId || null,
        person_name: personName.trim(),
        is_recurring: isRecurring,
        note: note.trim(),
      };
      if (editing) {
        await apiRequest(`/api/bills/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        notify("แก้ไขรายการที่ต้องจ่ายเรียบร้อยแล้ว");
      } else {
        await apiRequest("/api/bills", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        notify(`เพิ่ม “${payload.title}” (${formatTHB(payload.amount)}) แล้ว`);
      }
      setModalOpen(false);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "บันทึกรายการไม่สำเร็จ", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const openPayModal = (bill: MonthlyBill) => {
    setPayTarget(bill);
    setPaidAmount(String(bill.amount));
    setPaidDate(getTodayISO());
    setRecordTx(accounts.length > 0);
    setPayAccountId(accounts[0]?.id || "");
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const num = Number(paidAmount);
    if (!Number.isFinite(num) || num <= 0) {
      notify("กรุณาระบุจำนวนเงินมากกว่า 0", "error");
      return;
    }
    setPaySubmitting(true);
    try {
      await apiRequest(`/api/bills/${payTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          action: "pay",
          paid_amount: roundMoney(num),
          paid_date: paidDate || getTodayISO(),
          record_transaction: recordTx && Boolean(payAccountId),
          account_id: recordTx && payAccountId ? payAccountId : null,
        }),
      });
      notify(
        recordTx && payAccountId
          ? `จ่าย “${payTarget.title}” ${formatTHB(num)} และบันทึกรายจ่ายแล้ว`
          : `ทำเครื่องหมายจ่าย “${payTarget.title}” แล้ว`
      );
      setPayTarget(null);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "อัปเดตสถานะการจ่ายไม่สำเร็จ", "error");
    } finally {
      setPaySubmitting(false);
    }
  };

  const handleUnpay = async (bill: MonthlyBill) => {
    try {
      await apiRequest(`/api/bills/${bill.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "unpay" }),
      });
      notify(
        bill.paid_transaction_id
          ? "ยกเลิกสถานะจ่ายแล้ว (หากต้องการลบรายจ่ายในหน้าธุรกรรม สามารถลบแยกได้)"
          : "เปลี่ยนสถานะกลับเป็นยังไม่จ่ายแล้ว",
        "info"
      );
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ยกเลิกสถานะไม่สำเร็จ", "error");
    }
  };

  const handleDeleteBill = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/bills/${deleteTarget.id}`, { method: "DELETE" });
      notify("ลบรายการที่ต้องจ่ายเรียบร้อยแล้ว");
      setDeleteTarget(null);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ลบรายการไม่สำเร็จ", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyRecurring = async () => {
    setCopying(true);
    try {
      const res = await apiRequest<{ count: number }>("/api/bills/copy-recurring", {
        method: "POST",
        body: JSON.stringify({ month: selectedMonth }),
      });
      notify(`ดึงรายการประจำจากเดือนก่อนมาเพิ่มแล้ว ${res.count} รายการ`);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ดึงรายการประจำไม่สำเร็จ", "error");
    } finally {
      setCopying(false);
    }
  };

  return (
    <AppShell
      title="รายการที่ต้องจ่ายเดือนนี้"
      subtitle={`ติดตามบิลและค่าใช้จ่ายประจำเดือน${formatThaiMonth(selectedMonth)}`}
      headerAction={
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>เพิ่มรายการ</span>
        </button>
      }
    >
      <div className="space-y-5">
        {/* Month Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center gap-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-1">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              เดือนก่อน
            </button>
            <span className="px-3 py-1.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
              {formatThaiMonth(selectedMonth)}
            </span>
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              เดือนถัดไป
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {selectedMonth !== currentMonth && (
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonth)}
                className="px-3 py-2 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                กลับเดือนนี้
              </button>
            )}
            {copyableRecurringCount > 0 && (
              <button
                type="button"
                disabled={copying}
                onClick={handleCopyRecurring}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs font-semibold disabled:opacity-60"
              >
                <Copy className="w-3.5 h-3.5" />
                {copying ? "กำลังดึง..." : `ดึงบิลประจำเดือนก่อน (+${copyableRecurringCount})`}
              </button>
            )}
          </div>
        </div>

        {/* Hero Summary Banner */}
        <section className="rounded-3xl bg-gradient-to-br from-indigo-600 via-blue-600 to-cyan-600 p-6 text-white shadow-lg shadow-indigo-600/20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs text-indigo-100">
                ยอดคงเหลือที่ต้องจ่าย • {formatThaiMonth(selectedMonth)} ({summary.unpaidCount}{" "}
                รายการค้างจ่าย
                {summary.paidCount > 0 ? ` • จ่ายแล้ว ${summary.paidCount}` : ""})
              </p>
              <p className="text-3xl sm:text-4xl font-bold tabular-nums mt-1">
                {formatTHB(summary.remainingTotal)}
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/20 hover:bg-white/30 text-xs font-semibold self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              เพิ่มรายการที่ต้องจ่าย
            </button>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-indigo-100 mb-1.5">
              <span>ความคืบหน้าการจ่ายเดือนนี้</span>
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
              <p className="text-[11px] text-indigo-100">ต้องจ่ายทั้งหมด</p>
              <p className="text-sm sm:text-base font-bold tabular-nums mt-0.5">
                {formatTHB(summary.totalDue)}
              </p>
            </div>
            <div className="rounded-2xl bg-white/15 px-3 py-2.5">
              <p className="text-[11px] text-indigo-100">จ่ายแล้ว</p>
              <p className="text-sm sm:text-base font-bold tabular-nums text-emerald-200 mt-0.5">
                {formatTHB(summary.paidTotal)}
              </p>
            </div>
            <div className="rounded-2xl bg-white/15 px-3 py-2.5">
              <p className="text-[11px] text-indigo-100">คงเหลือ</p>
              <p className="text-sm sm:text-base font-bold tabular-nums mt-0.5">
                {formatTHB(summary.remainingTotal)}
              </p>
            </div>
          </div>
        </section>

        {/* Filter Tabs */}
        {summary.totalCount > 0 && (
          <div className="inline-flex gap-1 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800">
            {(
              [
                ["all", `ทั้งหมด (${summary.totalCount})`],
                ["unpaid", `ยังไม่จ่าย (${summary.unpaidCount})`],
                ["paid", `จ่ายแล้ว (${summary.paidCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  filter === key
                    ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Bill List */}
        {visibleBills.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center">
            <CalendarClock className="w-10 h-10 mx-auto text-indigo-500/70 mb-2" />
            <p className="text-sm font-bold text-slate-900 dark:text-white mb-1">
              {summary.totalCount === 0
                ? `ยังไม่มีรายการที่ต้องจ่ายในเดือน${formatThaiMonth(selectedMonth)}`
                : "ไม่มีรายการในหมวดนี้"}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              เพิ่มรายการบิลและค่าใช้จ่ายประจำเดือน เช่น ค่าเช่า ค่าไฟ ค่าเน็ต ผ่อนชำระ
              พร้อมยอดเงินที่ต้องจ่าย
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={openCreateModal}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
              >
                + เพิ่มรายการที่ต้องจ่าย
              </button>
              {copyableRecurringCount > 0 && (
                <button
                  type="button"
                  disabled={copying}
                  onClick={handleCopyRecurring}
                  className="px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-xs font-semibold"
                >
                  ดึงบิลประจำเดือนก่อน (+{copyableRecurringCount})
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleBills.map((bill) => {
              const cat = bill.category_id ? categoryMap.get(bill.category_id) : null;
              const due = getDueBadge(bill);
              const paidAcc = bill.paid_account_id ? accountMap.get(bill.paid_account_id) : null;
              return (
                <div
                  key={bill.id}
                  className={`rounded-3xl bg-white dark:bg-slate-900 border ${
                    bill.is_paid
                      ? "border-emerald-200 dark:border-emerald-800/70"
                      : "border-slate-200/80 dark:border-slate-800"
                  } p-4 sm:p-5`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className="w-10 h-10 rounded-2xl flex items-center justify-center text-white text-sm font-bold shrink-0 mt-0.5"
                        style={{
                          background: bill.is_paid ? "#059669" : cat?.color || "#4F46E5",
                        }}
                      >
                        {bill.is_paid ? <Check className="w-5 h-5" /> : (cat?.name || "บ")[0]}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3
                            className={`text-sm sm:text-base font-bold truncate ${
                              bill.is_paid
                                ? "line-through text-slate-400"
                                : "text-slate-900 dark:text-white"
                            }`}
                          >
                            {bill.title}
                          </h3>
                          {bill.is_recurring && (
                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                              ประจำทุกเดือน
                            </span>
                          )}
                          {cat && (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-medium">
                              {cat.name}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${due.cls}`}>
                            {due.label}
                          </span>
                          {bill.person_name && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium">
                              จ่ายให้: {bill.person_name}
                            </span>
                          )}
                          {paidAcc && (
                            <span className="text-[11px] text-slate-400">
                              หักจาก {paidAcc.name}
                            </span>
                          )}
                        </div>

                        {bill.note && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                            {bill.note}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:flex-col sm:items-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800 shrink-0">
                      <div className="sm:text-right">
                        <p className="text-[11px] text-slate-400">จำนวนที่ต้องจ่าย</p>
                        <p
                          className={`text-base sm:text-lg font-bold tabular-nums ${
                            bill.is_paid
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {formatTHB(bill.amount)}
                        </p>
                        {bill.is_paid &&
                          bill.paid_amount != null &&
                          Math.abs(bill.paid_amount - bill.amount) > 0.009 && (
                            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums">
                              จ่ายจริง {formatTHB(bill.paid_amount)}
                            </p>
                          )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {bill.is_paid ? (
                          <button
                            type="button"
                            onClick={() => handleUnpay(bill)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            ยกเลิกจ่าย
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openPayModal(bill)}
                            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
                          >
                            <Check className="w-3.5 h-3.5" />
                            จ่ายแล้ว
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(bill)}
                          aria-label="แก้ไข"
                          className="p-2 rounded-xl text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/15"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(bill)}
                          aria-label="ลบ"
                          className="p-2 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Bill Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editing
                  ? "แก้ไขรายการที่ต้องจ่าย"
                  : `เพิ่มรายการที่ต้องจ่าย (${formatThaiMonth(selectedMonth, "short")})`}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBill} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  ชื่อรายการที่ต้องจ่าย *
                </label>
                <div className="flex gap-1.5">
                  <input
                    required
                    maxLength={120}
                    list="bill-candidate-list"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="เช่น ค่าเช่าห้อง, ค่าไฟ, ค่าเน็ต, ผ่อนรถ"
                    className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                  <datalist id="bill-candidate-list">
                    {billCandidates.map((c) => (
                      <option key={c.title} value={c.title} />
                    ))}
                  </datalist>
                  {billCandidates.length > 0 && (
                    <select
                      aria-label="เลือกจากรายการที่มีอยู่แล้ว"
                      value=""
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        if (!Number.isNaN(idx) && billCandidates[idx]) {
                          applyCandidate(billCandidates[idx]);
                        }
                      }}
                      className="max-w-[144px] min-h-[44px] px-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-xs font-semibold shrink-0"
                    >
                      <option value="">เลือกเดิม ({billCandidates.length})</option>
                      {billCandidates.map((c, idx) => (
                        <option key={`${c.source}-${c.title}`} value={idx}>
                          {c.title}
                          {c.amount ? ` (${formatTHB(c.amount)})` : ""}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {billCandidates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {billCandidates.slice(0, 6).map((c) => (
                      <button
                        key={`chip-${c.source}-${c.title}`}
                        type="button"
                        onClick={() => applyCandidate(c)}
                        className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-medium"
                      >
                        {c.title}
                        {c.source === "debt" ? " (หนี้)" : ""}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold mb-1">
                    จำนวนเงินที่ต้องจ่าย (บาท) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-w-0 h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base font-bold tabular-nums"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold mb-1">
                    ครบกำหนดวันที่ (1–31)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="31"
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    placeholder="เช่น 25"
                    className="w-full min-w-0 h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[1, 5, 10, 15, 25, 31].map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setDueDay(String(day))}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold"
                  >
                    วันที่ {day === 31 ? "สิ้นเดือน" : day}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">หมวดหมู่รายจ่าย</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="">ไม่ระบุหมวดหมู่</option>
                  {expenseCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  ผู้รับเงิน / ผู้ที่เกี่ยวข้อง (ไม่บังคับ)
                </label>
                <div className="flex gap-1.5">
                  <input
                    maxLength={100}
                    list="bill-people-list"
                    value={personName}
                    onChange={(e) => setPersonName(e.target.value)}
                    placeholder="เช่น การไฟฟ้า, เจ้าของหอ, ธนาคาร"
                    className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                  <datalist id="bill-people-list">
                    {existingPeople.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                  {existingPeople.length > 0 && (
                    <select
                      aria-label="เลือกจากรายชื่อที่มีอยู่แล้ว"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) setPersonName(e.target.value);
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

              <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="w-4 h-4 rounded accent-indigo-600"
                />
                <div>
                  <p className="text-xs font-semibold">เป็นรายการจ่ายประจำทุกเดือน</p>
                  <p className="text-[11px] text-slate-400">
                    สามารถกดดึงไปใช้ต่อในเดือนถัดไปได้ในคลิกเดียว
                  </p>
                </div>
              </label>

              <div>
                <label className="block text-xs font-semibold mb-1">หมายเหตุ (ไม่บังคับ)</label>
                <input
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="เช่น เลขที่บัญชี/หักอัตโนมัติ"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-60"
              >
                {submitting
                  ? "กำลังบันทึก..."
                  : editing
                  ? "บันทึกการแก้ไข"
                  : "บันทึกรายการที่ต้องจ่าย"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Pay Bill Modal */}
      {payTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPayTarget(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                ยืนยันการจ่าย • {payTarget.title}
              </h3>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmPay} className="space-y-3.5">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-3 flex items-center justify-between text-xs">
                <span className="text-slate-500">ยอดที่ตั้งไว้</span>
                <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                  {formatTHB(payTarget.amount)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold mb-1">
                    ยอดที่จ่ายจริง (บาท) *
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    required
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    className="w-full min-w-0 h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base font-bold tabular-nums"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold mb-1">วันที่จ่าย *</label>
                  <input
                    type="date"
                    required
                    value={paidDate}
                    onChange={(e) => setPaidDate(e.target.value)}
                    className="block w-full max-w-full min-w-0 h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs appearance-none"
                  />
                </div>
              </div>

              {accounts.length > 0 ? (
                <>
                  <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recordTx}
                      onChange={(e) => setRecordTx(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded accent-emerald-600"
                    />
                    <div>
                      <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                        บันทึกลงรายการรายจ่าย & หักยอดบัญชีอัตโนมัติ
                      </p>
                      <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                        นำติ๊กออกได้ หากคุณบันทึกรายจ่ายนี้ไว้ในหน้าธุรกรรมแล้ว
                      </p>
                    </div>
                  </label>

                  {recordTx && (
                    <div>
                      <label className="block text-xs font-semibold mb-1">หักเงินจากบัญชี</label>
                      <select
                        value={payAccountId}
                        onChange={(e) => setPayAccountId(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                      >
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({formatTHB(a.balance)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-slate-400">
                  ยังไม่มีบัญชีในระบบ จะทำเครื่องหมายว่าจ่ายแล้วโดยไม่หักยอดบัญชี
                </p>
              )}

              <button
                type="submit"
                disabled={paySubmitting}
                className="w-full min-h-[46px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-60"
              >
                {paySubmitting ? "กำลังบันทึก..." : "ยืนยันว่าจ่ายแล้ว"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Custom Delete Confirmation Popup */}
      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `ยืนยันการลบรายการ “${deleteTarget.title}”?` : ""}
        description={
          deleteTarget
            ? `จำนวนที่ต้องจ่าย ${formatTHB(deleteTarget.amount)} (${formatThaiMonth(
                deleteTarget.month,
                "short"
              )}) ต้องการลบรายการนี้ใช่หรือไม่?`
            : ""
        }
        warning={
          deleteTarget?.paid_transaction_id
            ? "รายจ่ายที่บันทึกไว้ในหน้าธุรกรรมจะยังคงอยู่ตามปกติ"
            : undefined
        }
        confirmLabel="ลบรายการ"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteBill}
      />
    </AppShell>
  );
}
