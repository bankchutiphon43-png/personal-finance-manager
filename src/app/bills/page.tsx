"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bookmark,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
  Users,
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
import {
  getDueDateISO,
  getMonthBillsWithSync,
  resolveBillDueDate,
} from "@/lib/bill-sync";
import type { BillPreset, MonthlyBill } from "@/types/finance";

interface BillCandidate {
  title: string;
  amount: number | null;
  due_day: number | null;
  person_name: string;
  note: string;
  isSaved: boolean;
}

function extractDayFromIso(iso: string): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = Number(iso.slice(8, 10));
  return d >= 1 && d <= 31 ? d : null;
}

function getDueBadge(
  bill: MonthlyBill,
  effectivePaid: boolean,
  effectivePaidDate: string | null,
  autoSynced: boolean
): { label: string; cls: string } {
  if (effectivePaid) {
    const prefix = autoSynced ? "จ่ายแล้วจากรายจ่าย" : "จ่ายแล้ว";
    return {
      label: effectivePaidDate ? `${prefix} ${formatThaiDate(effectivePaidDate)}` : prefix,
      cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    };
  }
  const dueIso = resolveBillDueDate(bill);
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
  const { monthlyBills, billPresets, transactions, titlePresets, debts, refresh, notify } =
    useFinance();

  const currentMonth = getCurrentMonthISO();
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [filter, setFilter] = useState<"all" | "unpaid" | "paid">("all");
  const [selectedPersonKey, setSelectedPersonKey] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const m = params.get("month");
    if (m && /^\d{4}-\d{2}$/.test(m)) {
      setSelectedMonth(m);
    }
  }, []);

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MonthlyBill | null>(null);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [personName, setPersonName] = useState("");
  const [savePreset, setSavePreset] = useState(true);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Saved presets manager modal
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [presetTitle, setPresetTitle] = useState("");
  const [presetAmount, setPresetAmount] = useState("");
  const [presetDueDate, setPresetDueDate] = useState("");
  const [presetPerson, setPresetPerson] = useState("");
  const [presetSubmitting, setPresetSubmitting] = useState(false);

  // Delete modals
  const [deleteTarget, setDeleteTarget] = useState<MonthlyBill | null>(null);
  const [deletePresetTarget, setDeletePresetTarget] = useState<BillPreset | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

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
    billPresets.forEach((p) => push(p.person_name));
    transactions.forEach((t) => push(t.person_name));
    titlePresets.forEach((p) => push(p.person_name));
    debts.forEach((d) => push(d.creditor));
    return list;
  }, [monthlyBills, billPresets, transactions, titlePresets, debts]);

  const { savedCandidates, historyCandidates, allCandidates } = useMemo(() => {
    const seen = new Set<string>();
    const saved: BillCandidate[] = [];
    const history: BillCandidate[] = [];
    const add = (
      rawTitle: string,
      rawAmt: number | null | undefined,
      rawDueDay: number | null | undefined,
      rawPerson: string | null | undefined,
      rawNote: string | null | undefined,
      isSaved: boolean
    ) => {
      const clean = (rawTitle || "").trim();
      if (!clean) return;
      const key = normKey(clean);
      if (seen.has(key)) return;
      seen.add(key);
      const item: BillCandidate = {
        title: clean,
        amount: rawAmt && rawAmt > 0 ? roundMoney(rawAmt) : null,
        due_day: rawDueDay ?? null,
        person_name: (rawPerson || "").trim(),
        note: (rawNote || "").trim(),
        isSaved,
      };
      if (isSaved) saved.push(item);
      else history.push(item);
    };

    billPresets.forEach((p) =>
      add(p.title, p.default_amount, p.due_day, p.person_name, p.note, true)
    );
    [...monthlyBills]
      .sort((a, b) => b.month.localeCompare(a.month))
      .forEach((b) =>
        add(
          b.title,
          b.amount,
          b.due_day ?? extractDayFromIso(b.due_date || ""),
          b.person_name,
          b.note,
          false
        )
      );

    return {
      savedCandidates: saved,
      historyCandidates: history,
      allCandidates: [...saved, ...history],
    };
  }, [billPresets, monthlyBills]);

  const enrichedMonthBills = useMemo(
    () => getMonthBillsWithSync(monthlyBills, transactions, selectedMonth),
    [monthlyBills, transactions, selectedMonth]
  );

  const summary = useMemo(() => {
    const paidItems = enrichedMonthBills.filter((x) => x.effectivePaid);
    const unpaidItems = enrichedMonthBills.filter((x) => !x.effectivePaid);
    const autoSyncedCount = enrichedMonthBills.filter((x) => x.autoSynced).length;
    const totalDue = roundMoney(enrichedMonthBills.reduce((s, x) => s + x.bill.amount, 0));
    const paidTotal = roundMoney(paidItems.reduce((s, x) => s + x.bill.amount, 0));
    const remainingTotal = roundMoney(unpaidItems.reduce((s, x) => s + x.bill.amount, 0));
    const pct = totalDue > 0 ? Math.min(100, (paidTotal / totalDue) * 100) : 0;
    return {
      totalCount: enrichedMonthBills.length,
      paidCount: paidItems.length,
      unpaidCount: unpaidItems.length,
      autoSyncedCount,
      totalDue,
      paidTotal,
      remainingTotal,
      pct,
    };
  }, [enrichedMonthBills]);

  const existingKeysInMonth = useMemo(
    () => new Set(enrichedMonthBills.map((x) => normKey(x.bill.title))),
    [enrichedMonthBills]
  );

  const importablePresetCount = useMemo(
    () => billPresets.filter((p) => !existingKeysInMonth.has(normKey(p.title))).length,
    [billPresets, existingKeysInMonth]
  );

  const copyableRecurringCount = useMemo(() => {
    const prevMonth = shiftMonth(selectedMonth, -1);
    return monthlyBills.filter(
      (b) => b.month === prevMonth && b.is_recurring && !existingKeysInMonth.has(normKey(b.title))
    ).length;
  }, [monthlyBills, existingKeysInMonth, selectedMonth]);

  const personSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        isUnspecified: boolean;
        totalDue: number;
        paidTotal: number;
        remainingTotal: number;
        totalCount: number;
        paidCount: number;
        unpaidCount: number;
      }
    >();

    for (const item of enrichedMonthBills) {
      const clean = (item.bill.person_name || "").trim();
      const key = clean ? normKey(clean) : "__UNSPECIFIED__";
      const cur = map.get(key) ?? {
        key,
        label: clean || "ไม่ระบุผู้ที่เกี่ยวข้อง",
        isUnspecified: !clean,
        totalDue: 0,
        paidTotal: 0,
        remainingTotal: 0,
        totalCount: 0,
        paidCount: 0,
        unpaidCount: 0,
      };
      cur.totalDue = roundMoney(cur.totalDue + item.bill.amount);
      cur.totalCount += 1;
      if (item.effectivePaid) {
        cur.paidTotal = roundMoney(cur.paidTotal + item.bill.amount);
        cur.paidCount += 1;
      } else {
        cur.remainingTotal = roundMoney(cur.remainingTotal + item.bill.amount);
        cur.unpaidCount += 1;
      }
      map.set(key, cur);
    }

    return Array.from(map.values())
      .map((p) => ({
        ...p,
        pct: p.totalDue > 0 ? Math.min(100, (p.paidTotal / p.totalDue) * 100) : 0,
      }))
      .sort((a, b) => {
        if (a.isUnspecified !== b.isUnspecified) return a.isUnspecified ? 1 : -1;
        if (b.remainingTotal !== a.remainingTotal) return b.remainingTotal - a.remainingTotal;
        return b.totalDue - a.totalDue;
      });
  }, [enrichedMonthBills]);

  const activePersonKey =
    selectedPersonKey && personSummaries.some((p) => p.key === selectedPersonKey)
      ? selectedPersonKey
      : null;

  const visibleBills = useMemo(() => {
    let list = enrichedMonthBills;
    if (activePersonKey) {
      list = list.filter((x) => {
        const clean = (x.bill.person_name || "").trim();
        const key = clean ? normKey(clean) : "__UNSPECIFIED__";
        return key === activePersonKey;
      });
    }
    if (filter === "unpaid") return list.filter((x) => !x.effectivePaid);
    if (filter === "paid") return list.filter((x) => x.effectivePaid);
    return list;
  }, [enrichedMonthBills, filter, activePersonKey]);

  const openCreateModal = () => {
    setEditing(null);
    setTitle("");
    setAmount("");
    setDueDate("");
    setPersonName("");
    setSavePreset(true);
    setNote("");
    setModalOpen(true);
  };

  const openEditModal = (bill: MonthlyBill) => {
    setEditing(bill);
    setTitle(bill.title);
    setAmount(String(bill.amount));
    setDueDate(resolveBillDueDate(bill) || "");
    setPersonName(bill.person_name || "");
    setSavePreset(bill.is_recurring);
    setNote(bill.note || "");
    setModalOpen(true);
  };

  const applyCandidate = (cand: BillCandidate) => {
    setTitle(cand.title);
    if (cand.amount) setAmount(String(cand.amount));
    if (cand.due_day) setDueDate(getDueDateISO(selectedMonth, cand.due_day) || "");
    if (cand.person_name && !personName.trim()) setPersonName(cand.person_name);
    if (cand.note && !note.trim()) setNote(cand.note);
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = Number(amount);
    if (!title.trim() || !Number.isFinite(numAmount) || numAmount <= 0) {
      notify("กรุณากรอกชื่อรายการและจำนวนเงินที่ต้องจ่ายให้ถูกต้อง", "error");
      return;
    }
    const cleanDate = dueDate.trim() || null;
    const dueDay = cleanDate ? extractDayFromIso(cleanDate) : null;

    setSubmitting(true);
    try {
      const payload = {
        month: editing?.month || selectedMonth,
        title: title.trim(),
        amount: roundMoney(numAmount),
        due_day: dueDay,
        due_date: cleanDate,
        person_name: personName.trim(),
        is_recurring: savePreset,
        save_preset: savePreset,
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
        notify(
          savePreset
            ? `เพิ่ม “${payload.title}” และบันทึกไว้ใช้เดือนถัดไปแล้ว`
            : `เพิ่ม “${payload.title}” (${formatTHB(payload.amount)}) แล้ว`
        );
      }
      setModalOpen(false);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "บันทึกรายการไม่สำเร็จ", "error");
    } finally {
      setSubmitting(false);
    }
  };

  // Instant 1-tap standalone toggle (NEVER touches income/expense or account balances)
  const handleTogglePaid = async (bill: MonthlyBill) => {
    setTogglingId(bill.id);
    try {
      await apiRequest(`/api/bills/${bill.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "toggle", paid_date: getTodayISO() }),
      });
      notify(
        !bill.is_paid
          ? `ติ๊กจ่าย “${bill.title}” แล้ว (${formatTHB(bill.amount)})`
          : `เปลี่ยน “${bill.title}” เป็นยังไม่จ่ายแล้ว`,
        !bill.is_paid ? "success" : "info"
      );
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "อัปเดตสถานะไม่สำเร็จ", "error");
    } finally {
      setTogglingId(null);
    }
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetTitle.trim()) return;
    const rawAmt = presetAmount.trim() !== "" ? Number(presetAmount) : null;
    if (rawAmt !== null && (!Number.isFinite(rawAmt) || rawAmt <= 0)) {
      notify("จำนวนเงินเริ่มต้นต้องมากกว่า 0", "error");
      return;
    }
    setPresetSubmitting(true);
    try {
      await apiRequest("/api/bill-presets", {
        method: "POST",
        body: JSON.stringify({
          title: presetTitle.trim(),
          default_amount: rawAmt ? roundMoney(rawAmt) : null,
          due_day: extractDayFromIso(presetDueDate),
          person_name: presetPerson.trim(),
          note: "",
        }),
      });
      notify(`บันทึก “${presetTitle.trim()}” ไว้ใช้เดือนถัดไปแล้ว`);
      setPresetTitle("");
      setPresetAmount("");
      setPresetDueDate("");
      setPresetPerson("");
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "บันทึกรายการไม่สำเร็จ", "error");
    } finally {
      setPresetSubmitting(false);
    }
  };

  const handleAddBillFromPreset = async (preset: BillPreset) => {
    if (!preset.default_amount || preset.default_amount <= 0) {
      setPresetsOpen(false);
      setEditing(null);
      setTitle(preset.title);
      setAmount("");
      setDueDate(preset.due_day ? getDueDateISO(selectedMonth, preset.due_day) || "" : "");
      setPersonName(preset.person_name || "");
      setSavePreset(true);
      setNote(preset.note || "");
      setModalOpen(true);
      notify(`ดึง “${preset.title}” แล้ว กรุณาระบุจำนวนเงิน`, "info");
      return;
    }
    try {
      await apiRequest("/api/bills", {
        method: "POST",
        body: JSON.stringify({
          month: selectedMonth,
          title: preset.title,
          amount: preset.default_amount,
          due_day: preset.due_day,
          due_date: preset.due_day ? getDueDateISO(selectedMonth, preset.due_day) : null,
          person_name: preset.person_name || "",
          is_recurring: true,
          save_preset: false,
          note: preset.note || "",
        }),
      });
      notify(`เพิ่ม “${preset.title}” ลง${formatThaiMonth(selectedMonth, "short")} แล้ว`);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "เพิ่มรายการไม่สำเร็จ", "error");
    }
  };

  const handleImportAllPresets = async () => {
    setBulkBusy(true);
    try {
      const res = await apiRequest<{ count: number }>("/api/bills/import-presets", {
        method: "POST",
        body: JSON.stringify({ month: selectedMonth }),
      });
      notify(`เพิ่มรายการที่บันทึกไว้ลงเดือนนี้แล้ว ${res.count} รายการ`);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ดึงรายการที่บันทึกไว้ไม่สำเร็จ", "error");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleCopyRecurring = async () => {
    setBulkBusy(true);
    try {
      const res = await apiRequest<{ count: number }>("/api/bills/copy-recurring", {
        method: "POST",
        body: JSON.stringify({ month: selectedMonth }),
      });
      notify(`ดึงรายการจากเดือนก่อนมาเพิ่มแล้ว ${res.count} รายการ`);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ดึงรายการจากเดือนก่อนไม่สำเร็จ", "error");
    } finally {
      setBulkBusy(false);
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

  const handleDeletePreset = async () => {
    if (!deletePresetTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/bill-presets/${deletePresetTarget.id}`, { method: "DELETE" });
      notify("ลบรายการที่บันทึกไว้เรียบร้อยแล้ว");
      setDeletePresetTarget(null);
      await refresh(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ลบรายการที่บันทึกไว้ไม่สำเร็จ", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell
      title="รายการที่ต้องจ่ายเดือนนี้"
      subtitle={`เช็กลิสต์ประจำเดือน${formatThaiMonth(selectedMonth)} (แยกอิสระจากรายรับ–รายจ่าย)`}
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
        {/* Month Switcher & Saved Templates Bar */}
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

          <div className="flex flex-wrap items-center gap-2">
            {selectedMonth !== currentMonth && (
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonth)}
                className="px-3 py-2 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                กลับเดือนนี้
              </button>
            )}
            <button
              type="button"
              onClick={() => setPresetsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold"
            >
              <Bookmark className="w-3.5 h-3.5 text-indigo-600" />
              รายการที่บันทึกไว้ ({billPresets.length})
            </button>
            {importablePresetCount > 0 && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={handleImportAllPresets}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold disabled:opacity-60"
              >
                <Copy className="w-3.5 h-3.5" />
                ดึงรายการที่บันทึกไว้ (+{importablePresetCount})
              </button>
            )}
            {copyableRecurringCount > 0 && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={handleCopyRecurring}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs font-semibold disabled:opacity-60"
              >
                <Copy className="w-3.5 h-3.5" />
                ดึงจากเดือนก่อน (+{copyableRecurringCount})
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
              <p className="text-[11px] text-indigo-100/90 mt-1">
                หากบันทึกรายจ่ายในเดือนเดียวกันที่ชื่อและยอดเงินตรงกัน จะเปลี่ยนเป็น “จ่ายแล้ว” อัตโนมัติ (กดติ๊กเองในหน้านี้ไม่กระทบยอดบัญชี)
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/20 hover:bg-white/30 text-xs font-semibold self-start sm:self-auto shrink-0"
            >
              <Plus className="w-4 h-4" />
              เพิ่มรายการที่ต้องจ่าย
            </button>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-indigo-100 mb-1.5">
              <span>
                ความคืบหน้าการจ่ายเดือนนี้ ({summary.paidCount}/{summary.totalCount} รายการ)
              </span>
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

          {summary.autoSyncedCount > 0 && (
            <div className="mt-3 rounded-2xl bg-white/15 px-3.5 py-2 text-[11px] text-indigo-50 flex items-center justify-between">
              <span>ซิงก์เป็น “จ่ายแล้ว” อัตโนมัติจากรายจ่ายในเดือนนี้</span>
              <strong className="tabular-nums text-emerald-200">
                {summary.autoSyncedCount} รายการ
              </strong>
            </div>
          )}
        </section>

        {/* Per-Person Summary Section */}
        {personSummaries.length > 0 && (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    สรุปยอดตามผู้ที่เกี่ยวข้อง ({personSummaries.length})
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    แตะที่รายชื่อเพื่อกรองดูเฉพาะรายการของคนนั้นในเดือน{formatThaiMonth(selectedMonth, "short")}
                  </p>
                </div>
              </div>
              {activePersonKey && (
                <button
                  type="button"
                  onClick={() => setSelectedPersonKey(null)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                >
                  แสดงทุกคน
                </button>
              )}
            </div>

            <div className="max-h-[340px] overflow-y-auto custom-scrollbar pr-1.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {personSummaries.map((p) => {
                const isSelected = activePersonKey === p.key;
                const allDone = p.remainingTotal <= 0;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setSelectedPersonKey(isSelected ? null : p.key)}
                    className={`text-left rounded-2xl p-3.5 border transition-all ${
                      isSelected
                        ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/15 ring-2 ring-indigo-300/60 dark:ring-indigo-500/40"
                        : "border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-indigo-300 dark:hover:border-indigo-700"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {p.label}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          จ่ายแล้ว {p.paidCount}/{p.totalCount} รายการ
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          allDone
                            ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                            : "bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {allDone ? "ครบแล้ว" : `ค้าง ${p.unpaidCount}`}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px]">
                      <div>
                        <p className="text-slate-400">ต้องจ่าย</p>
                        <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                          {formatTHB(p.totalDue)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">จ่ายแล้ว</p>
                        <p className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                          {formatTHB(p.paidTotal)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-slate-400">คงเหลือ</p>
                        <p
                          className={`font-bold tabular-nums mt-0.5 ${
                            allDone
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {formatTHB(p.remainingTotal)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2.5 h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-700 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          allDone ? "bg-emerald-500" : "bg-indigo-500"
                        }`}
                        style={{ width: `${p.pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Filter Tabs */}
        {summary.totalCount > 0 && (
          <div className="flex flex-wrap items-center gap-2">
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
            {activePersonKey && (
              <button
                type="button"
                onClick={() => setSelectedPersonKey(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-semibold"
              >
                <span>
                  กำลังกรอง:{" "}
                  {personSummaries.find((p) => p.key === activePersonKey)?.label}
                </span>
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Bill Checklist Cards */}
        {visibleBills.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center">
            <CalendarClock className="w-10 h-10 mx-auto text-indigo-500/70 mb-2" />
            <p className="text-sm font-bold text-slate-900 dark:text-white mb-1">
              {summary.totalCount === 0
                ? `ยังไม่มีรายการที่ต้องจ่ายในเดือน${formatThaiMonth(selectedMonth)}`
                : "ไม่มีรายการในหมวดนี้"}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              บันทึกรายการที่ต้องจ่ายและยอดเงินไว้เช็กความครบถ้วน ระบบจะจับคู่กับรายจ่ายที่ชื่อและจำนวนเงินตรงกันให้อัตโนมัติ
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={openCreateModal}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
              >
                + เพิ่มรายการที่ต้องจ่าย
              </button>
              {importablePresetCount > 0 && (
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={handleImportAllPresets}
                  className="px-4 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-semibold"
                >
                  ดึงรายการที่บันทึกไว้ (+{importablePresetCount})
                </button>
              )}
              {copyableRecurringCount > 0 && (
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={handleCopyRecurring}
                  className="px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-xs font-semibold"
                >
                  ดึงจากเดือนก่อน (+{copyableRecurringCount})
                </button>
              )}
            </div>
          </div>
        ) : (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            {/* Desktop / Tablet Unified Compact Table */}
            <div className="hidden md:block max-h-[540px] overflow-auto custom-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-50/95 dark:bg-slate-800/95 backdrop-blur-xs border-b border-slate-200/80 dark:border-slate-700 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 pl-4 pr-2 w-10 text-center">สถานะ</th>
                    <th className="py-2.5 px-3">รายการ</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">ผู้ที่เกี่ยวข้อง</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">กำหนดจ่าย</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">จำนวนเงิน</th>
                    <th className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {visibleBills.map(
                    ({ bill, matchedTx, effectivePaid, effectivePaidDate, autoSynced }) => {
                      const due = getDueBadge(bill, effectivePaid, effectivePaidDate, autoSynced);
                      const busy = togglingId === bill.id;
                      return (
                        <tr
                          key={bill.id}
                          className={`transition-colors ${
                            effectivePaid
                              ? "bg-emerald-50/25 dark:bg-emerald-950/15 hover:bg-emerald-50/45 dark:hover:bg-emerald-950/25"
                              : "hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                          }`}
                        >
                          <td className="py-2.5 pl-4 pr-2 text-center align-middle">
                            {autoSynced ? (
                              <span
                                title="ซิงก์จากรายจ่ายอัตโนมัติ"
                                className="inline-flex w-7 h-7 rounded-lg items-center justify-center bg-emerald-600 text-white"
                              >
                                <Check className="w-4 h-4" />
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleTogglePaid(bill)}
                                aria-label={
                                  effectivePaid ? "ยกเลิกสถานะจ่ายแล้ว" : "ติ๊กว่าจ่ายแล้ว"
                                }
                                className={`inline-flex w-7 h-7 rounded-lg items-center justify-center transition-colors disabled:opacity-60 ${
                                  effectivePaid
                                    ? "bg-emerald-600 text-white"
                                    : "border-2 border-slate-300 dark:border-slate-600 text-transparent hover:border-emerald-500"
                                }`}
                              >
                                <Check className="w-4 h-4" />
                              </button>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-middle max-w-[280px]">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`text-sm font-semibold truncate ${
                                  effectivePaid
                                    ? "line-through text-slate-400"
                                    : "text-slate-900 dark:text-white"
                                }`}
                              >
                                {bill.title}
                              </span>
                              {autoSynced && (
                                <span className="px-1.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[10px] font-semibold whitespace-nowrap">
                                  ซิงก์รายจ่าย
                                </span>
                              )}
                              {bill.is_recurring && (
                                <span className="px-1.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold whitespace-nowrap">
                                  ใช้ซ้ำ
                                </span>
                              )}
                            </div>
                            {bill.note && (
                              <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                                {bill.note}
                              </p>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                            {bill.person_name ? (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium">
                                {bill.person_name}
                              </span>
                            ) : (
                              <span className="text-slate-400 dark:text-slate-600">—</span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${due.cls}`}
                            >
                              {due.label}
                            </span>
                          </td>

                          <td className="py-2.5 px-3 align-middle text-right whitespace-nowrap">
                            <span
                              className={`text-sm font-bold tabular-nums ${
                                effectivePaid
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {formatTHB(bill.amount)}
                            </span>
                          </td>

                          <td className="py-2.5 pl-3 pr-4 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 justify-end">
                              {autoSynced && matchedTx ? (
                                <Link
                                  href={`/transactions?q=${encodeURIComponent(matchedTx.title)}`}
                                  className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[11px] font-semibold"
                                >
                                  ดูรายจ่าย
                                </Link>
                              ) : (
                                <>
                                  {!effectivePaid && (
                                    <Link
                                      href={`/add?type=expense&billId=${encodeURIComponent(bill.id)}`}
                                      className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold transition-colors"
                                    >
                                      <ArrowUpRight className="w-3 h-3" />
                                      ลงรายจ่าย
                                    </Link>
                                  )}
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleTogglePaid(bill)}
                                    className={`inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                                      effectivePaid
                                        ? "border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                        : "bg-emerald-600 hover:bg-emerald-700 text-white"
                                    }`}
                                  >
                                    {effectivePaid ? (
                                      <>
                                        <RotateCcw className="w-3 h-3" />
                                        ยกเลิก
                                      </>
                                    ) : (
                                      <>
                                        <Check className="w-3 h-3" />
                                        จ่ายแล้ว
                                      </>
                                    )}
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditModal(bill)}
                                aria-label="แก้ไข"
                                className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/15"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(bill)}
                                aria-label="ลบ"
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15"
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
              {visibleBills.map(
                ({ bill, matchedTx, effectivePaid, effectivePaidDate, autoSynced }) => {
                  const due = getDueBadge(bill, effectivePaid, effectivePaidDate, autoSynced);
                  const busy = togglingId === bill.id;
                  return (
                    <div
                      key={bill.id}
                      className={`px-3.5 py-2.5 space-y-2 ${
                        effectivePaid ? "bg-emerald-50/25 dark:bg-emerald-950/15" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {autoSynced ? (
                            <span
                              title="ซิงก์จากรายจ่ายอัตโนมัติ"
                              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 bg-emerald-600 text-white"
                            >
                              <Check className="w-4 h-4" />
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleTogglePaid(bill)}
                              aria-label={
                                effectivePaid ? "ยกเลิกสถานะจ่ายแล้ว" : "ติ๊กว่าจ่ายแล้ว"
                              }
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-colors disabled:opacity-60 ${
                                effectivePaid
                                  ? "bg-emerald-600 text-white"
                                  : "border-2 border-slate-300 dark:border-slate-600 text-transparent hover:border-emerald-500"
                              }`}
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 flex-wrap">
                              <p
                                className={`text-sm font-bold truncate ${
                                  effectivePaid
                                    ? "line-through text-slate-400"
                                    : "text-slate-900 dark:text-white"
                                }`}
                              >
                                {bill.title}
                              </p>
                              {bill.is_recurring && (
                                <span className="px-1.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                                  ใช้ซ้ำ
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 flex-wrap mt-1">
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${due.cls}`}
                              >
                                {due.label}
                              </span>
                              {bill.person_name && (
                                <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
                                  {bill.person_name}
                                </span>
                              )}
                            </div>
                            {bill.note && (
                              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                                {bill.note}
                              </p>
                            )}
                          </div>
                        </div>

                        <span
                          className={`text-sm font-bold tabular-nums shrink-0 ${
                            effectivePaid
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {formatTHB(bill.amount)}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 pl-9">
                        {autoSynced && matchedTx ? (
                          <Link
                            href={`/transactions?q=${encodeURIComponent(matchedTx.title)}`}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[11px] font-semibold"
                          >
                            ดูรายจ่าย
                          </Link>
                        ) : (
                          <>
                            {!effectivePaid && (
                              <Link
                                href={`/add?type=expense&billId=${encodeURIComponent(bill.id)}`}
                                className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold"
                              >
                                <ArrowUpRight className="w-3 h-3" />
                                ลงรายจ่าย
                              </Link>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleTogglePaid(bill)}
                              className={`inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold disabled:opacity-60 ${
                                effectivePaid
                                  ? "border border-slate-200 dark:border-slate-700"
                                  : "bg-emerald-600 hover:bg-emerald-700 text-white"
                              }`}
                            >
                              {effectivePaid ? (
                                <>
                                  <RotateCcw className="w-3 h-3" />
                                  ยกเลิก
                                </>
                              ) : (
                                <>
                                  <Check className="w-3 h-3" />
                                  จ่ายแล้ว
                                </>
                              )}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(bill)}
                          aria-label="แก้ไข"
                          className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/15"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(bill)}
                          aria-label="ลบ"
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15"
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
                แสดง {visibleBills.length} รายการ
                {visibleBills.length > 8 ? " (เลื่อนขึ้น–ลงในตารางได้)" : ""}
              </span>
              <div className="flex items-center gap-3 tabular-nums">
                <span className="text-slate-600 dark:text-slate-300">
                  รวม{" "}
                  <strong className="text-slate-900 dark:text-white">
                    {formatTHB(visibleBills.reduce((s, x) => s + x.bill.amount, 0))}
                  </strong>
                </span>
                <span className="text-rose-600 dark:text-rose-400">
                  คงเหลือ{" "}
                  <strong>
                    {formatTHB(
                      visibleBills
                        .filter((x) => !x.effectivePaid)
                        .reduce((s, x) => s + x.bill.amount, 0)
                    )}
                  </strong>
                </span>
              </div>
            </div>
          </section>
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
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold">ชื่อรายการที่ต้องจ่าย *</label>
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      setPresetsOpen(true);
                    }}
                    className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    จัดการรายการที่บันทึกไว้ ({savedCandidates.length})
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <input
                    required
                    maxLength={120}
                    list="bill-candidate-list"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="พิมพ์เอง หรือเลือกจากที่บันทึกไว้"
                    className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                  <datalist id="bill-candidate-list">
                    {allCandidates.map((c) => (
                      <option key={c.title} value={c.title} />
                    ))}
                  </datalist>
                  {allCandidates.length > 0 && (
                    <select
                      aria-label="เลือกชื่อรายการที่บันทึกไว้"
                      value=""
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        if (!Number.isNaN(idx) && allCandidates[idx]) {
                          applyCandidate(allCandidates[idx]);
                        }
                      }}
                      className="max-w-[144px] min-h-[44px] px-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-semibold shrink-0"
                    >
                      <option value="">เลือกเดิม ({allCandidates.length})</option>
                      {savedCandidates.length > 0 && (
                        <optgroup label="รายการที่บันทึกไว้ใช้ซ้ำ">
                          {savedCandidates.map((c, i) => (
                            <option key={`saved-${c.title}`} value={i}>
                              {c.title}
                              {c.amount ? ` (${formatTHB(c.amount)})` : ""}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {historyCandidates.length > 0 && (
                        <optgroup label="เคยเพิ่มในเดือนอื่น">
                          {historyCandidates.map((c, j) => (
                            <option key={`hist-${c.title}`} value={savedCandidates.length + j}>
                              {c.title}
                              {c.amount ? ` (${formatTHB(c.amount)})` : ""}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  )}
                </div>
                {allCandidates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {allCandidates.slice(0, 8).map((c) => (
                      <button
                        key={`chip-${c.title}`}
                        type="button"
                        onClick={() => applyCandidate(c)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                          c.isSaved
                            ? "bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300"
                            : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        {c.title}
                        {c.isSaved ? " ★" : ""}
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
                  <label className="block text-xs font-semibold mb-1">วันครบกำหนด</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="block w-full max-w-full min-w-0 h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs appearance-none"
                  />
                </div>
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

              <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-indigo-50/60 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={savePreset}
                  onChange={(e) => setSavePreset(e.target.checked)}
                  className="w-4 h-4 rounded accent-indigo-600"
                />
                <div>
                  <p className="text-xs font-semibold">บันทึกรายการนี้ไว้ใช้เดือนถัดไป</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    เก็บชื่อ ยอดเงิน และวันที่ครบกำหนดไว้เลือกใช้ซ้ำในเดือนหน้าได้ทันที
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

      {/* Saved Bill Presets Manager Modal */}
      {presetsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPresetsOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl max-h-[90dvh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                รายการที่ต้องจ่าย (บันทึกไว้ใช้ซ้ำ)
              </h3>
              <button
                type="button"
                onClick={() => setPresetsOpen(false)}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSavePreset}
              className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-3.5 space-y-2.5"
            >
              <p className="text-xs font-bold">เพิ่มรายการเก็บไว้ใช้เดือนถัดไป</p>
              <input
                required
                maxLength={120}
                value={presetTitle}
                onChange={(e) => setPresetTitle(e.target.value)}
                placeholder="ชื่อรายการ เช่น ค่าเช่า, ค่าไฟ, ค่าเน็ต"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <div className="min-w-0">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    value={presetAmount}
                    onChange={(e) => setPresetAmount(e.target.value)}
                    placeholder="ยอดเริ่มต้น (ไม่บังคับ)"
                    className="w-full min-w-0 h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                  />
                </div>
                <div className="min-w-0">
                  <input
                    type="date"
                    aria-label="เลือกวันครบกำหนด"
                    value={presetDueDate}
                    onChange={(e) => setPresetDueDate(e.target.value)}
                    className="block w-full max-w-full min-w-0 h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs appearance-none"
                  />
                </div>
              </div>
              <div className="flex gap-1.5">
                <input
                  maxLength={100}
                  value={presetPerson}
                  onChange={(e) => setPresetPerson(e.target.value)}
                  placeholder="ผู้รับเงิน (ไม่บังคับ)"
                  className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
                {existingPeople.length > 0 && (
                  <select
                    aria-label="เลือกผู้รับเงินเดิม"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) setPresetPerson(e.target.value);
                    }}
                    className="max-w-[120px] min-h-[40px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold shrink-0"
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
              <button
                type="submit"
                disabled={presetSubmitting}
                className="w-full min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {presetSubmitting ? "กำลังบันทึก..." : "+ บันทึกเก็บไว้ใช้ซ้ำ"}
              </button>
            </form>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold">รายการที่บันทึกไว้ ({billPresets.length})</p>
                {importablePresetCount > 0 && (
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={async () => {
                      await handleImportAllPresets();
                      setPresetsOpen(false);
                    }}
                    className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400"
                  >
                    เพิ่มทั้งหมดลง {formatThaiMonth(selectedMonth, "short")}
                  </button>
                )}
              </div>

              {billPresets.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4">ยังไม่มีรายการที่บันทึกไว้</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[260px] overflow-y-auto custom-scrollbar pr-2">
                  {billPresets.map((p) => {
                    const inMonth = existingKeysInMonth.has(normKey(p.title));
                    return (
                      <div key={p.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{p.title}</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {[
                              p.default_amount ? formatTHB(p.default_amount) : "",
                              p.due_day ? `ทุกวันที่ ${p.due_day}` : "",
                              p.person_name || "",
                            ]
                              .filter(Boolean)
                              .join(" • ") || "เก็บชื่อไว้ใช้ซ้ำ"}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {inMonth ? (
                            <span className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                              มีในเดือนนี้แล้ว
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleAddBillFromPreset(p)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold"
                            >
                              + ใส่เดือนนี้
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeletePresetTarget(p)}
                            className="px-2 py-1 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 font-semibold"
                          >
                            ลบ
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Custom Delete Confirmation Popups */}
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
        confirmLabel="ลบรายการ"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteBill}
      />

      <ConfirmDeleteModal
        open={Boolean(deletePresetTarget)}
        title={
          deletePresetTarget
            ? `ยืนยันการลบรายการที่บันทึกไว้ “${deletePresetTarget.title}”?`
            : ""
        }
        description="รายการที่เพิ่มไว้ในเดือนต่าง ๆ จะยังคงอยู่ตามปกติ"
        confirmLabel="ลบรายการที่บันทึกไว้"
        loading={deleting}
        onCancel={() => setDeletePresetTarget(null)}
        onConfirm={handleDeletePreset}
      />
    </AppShell>
  );
}
