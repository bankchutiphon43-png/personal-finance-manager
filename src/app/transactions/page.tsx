"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  Edit3,
  Filter,
  Image as ImageIcon,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { apiRequest, useFinance } from "@/components/FinanceProvider";
import { IconGlyph } from "@/components/IconGlyph";
import { TransactionForm } from "@/components/TransactionForm";
import {
  formatTHB,
  formatThaiDate,
  getCurrentMonthISO,
  getMonthRange,
  getTodayISO,
} from "@/lib/format";
import type { Transaction, TransactionType } from "@/types/finance";

export default function TransactionsPage() {
  const { accounts, categories, transactions, accountMap, categoryMap, refresh, notify } =
    useFinance();

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TransactionType | "all">("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [accountFilter, setAccountFilter] = useState("");
  const [personFilter, setPersonFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const uniquePeople = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      if (tx.person_name?.trim()) set.add(tx.person_name.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "th"));
  }, [transactions]);

  const applyDatePreset = (preset: "all" | "today" | "week" | "month") => {
    if (preset === "all") {
      setStartDate("");
      setEndDate("");
      return;
    }
    const today = getTodayISO();
    if (preset === "today") {
      setStartDate(today);
      setEndDate(today);
    } else if (preset === "week") {
      const d = new Date();
      d.setDate(d.getDate() - 6);
      setStartDate(d.toISOString().slice(0, 10));
      setEndDate(today);
    } else if (preset === "month") {
      const range = getMonthRange(getCurrentMonthISO());
      setStartDate(range.start);
      setEndDate(range.end);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (categoryFilter && tx.category_id !== categoryFilter) return false;
      if (accountFilter && tx.account_id !== accountFilter && tx.to_account_id !== accountFilter) {
        return false;
      }
      if (personFilter && tx.person_name !== personFilter) return false;
      if (startDate && tx.transaction_date < startDate) return false;
      if (endDate && tx.transaction_date > endDate) return false;
      if (q) {
        const catName = tx.category_id ? categoryMap.get(tx.category_id)?.name || "" : "";
        const accName = accountMap.get(tx.account_id)?.name || "";
        const hay = `${tx.title} ${tx.person_name || ""} ${tx.note} ${catName} ${accName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    transactions,
    search,
    typeFilter,
    categoryFilter,
    accountFilter,
    personFilter,
    startDate,
    endDate,
    categoryMap,
    accountMap,
  ]);

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.type === "income") income += tx.amount;
      if (tx.type === "expense") expense += tx.amount;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of filtered) {
      const list = map.get(tx.transaction_date) ?? [];
      list.push(tx);
      map.set(tx.transaction_date, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const confirmDelete = async () => {
    if (!deletingTx || deleting) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/transactions/${deletingTx.id}`, { method: "DELETE" });
      notify("ลบรายการธุรกรรมและปรับยอดเงินเรียบร้อยแล้ว");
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
      title="รายการธุรกรรม"
      subtitle={`แสดง ${filtered.length} จากทั้งหมด ${transactions.length} รายการ`}
      headerAction={
        <Link
          href="/add"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden sm:inline">เพิ่มรายการ</span>
        </Link>
      }
    >
      <div className="space-y-5">
        {/* Search & Quick Filters */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อรายการ ชื่อบุคคล หมายเหตุ หมวดหมู่ หรือบัญชี..."
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`px-3.5 min-h-[44px] rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                showFilters || categoryFilter || accountFilter || personFilter || startDate || endDate
                  ? "border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                  : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              }`}
            >
              <Filter className="w-4 h-4" />
              <span>ตัวกรอง</span>
            </button>
          </div>

          {/* Type Chips */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "all", label: "ทั้งหมด" },
                { key: "expense", label: "รายจ่าย" },
                { key: "income", label: "รายรับ" },
                { key: "transfer", label: "โอนเงิน" },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTypeFilter(item.key)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  typeFilter === item.key
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {item.label}
              </button>
            ))}

            <div className="ml-auto flex gap-1.5">
              {(
                [
                  { key: "all", label: "ทุกวัน" },
                  { key: "today", label: "วันนี้" },
                  { key: "week", label: "7 วัน" },
                  { key: "month", label: "เดือนนี้" },
                ] as const
              ).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyDatePreset(p.key)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Expandable Advanced Filters */}
          {showFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  ตั้งแต่วันที่
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  ถึงวันที่
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  หมวดหมู่
                </label>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="">ทุกหมวดหมู่</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.type === "income" ? "รายรับ" : "รายจ่าย"})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  บัญชี
                </label>
                <select
                  value={accountFilter}
                  onChange={(e) => setAccountFilter(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="">ทุกบัญชี</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  ผู้ที่เกี่ยวข้อง
                </label>
                <select
                  value={personFilter}
                  onChange={(e) => setPersonFilter(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="">ทุกคน</option>
                  {uniquePeople.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Filtered Summary Strip */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">รายรับรวม</p>
            <p className="text-sm sm:text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
              {formatTHB(summary.income)}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">รายจ่ายรวม</p>
            <p className="text-sm sm:text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-0.5">
              {formatTHB(summary.expense)}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">สุทธิ</p>
            <p className="text-sm sm:text-base font-bold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
              {formatTHB(summary.net, { signed: true })}
            </p>
          </div>
        </div>

        {/* Grouped Transaction List */}
        {groupedByDate.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-10 text-center">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              ไม่พบรายการธุรกรรมที่ตรงกับเงื่อนไข
            </p>
            <Link
              href="/add"
              className="inline-flex items-center gap-1.5 mt-4 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              <Plus className="w-4 h-4" />
              เพิ่มรายการใหม่
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByDate.map(([date, items]) => (
              <div
                key={date}
                className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden"
              >
                <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {formatThaiDate(date, "weekday")}
                  </span>
                  <span className="text-[11px] text-slate-400">{items.length} รายการ</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {items.map((tx) => {
                    const cat = tx.category_id ? categoryMap.get(tx.category_id) : null;
                    const acc = accountMap.get(tx.account_id);
                    const toAcc = tx.to_account_id ? accountMap.get(tx.to_account_id) : null;
                    return (
                      <div
                        key={tx.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                          <span
                            className="w-10 h-10 rounded-2xl flex items-center justify-center text-white shrink-0"
                            style={{
                              backgroundColor:
                                tx.type === "transfer" ? "#2563EB" : cat?.color || "#64748B",
                            }}
                          >
                            {tx.type === "transfer" ? (
                              <ArrowLeftRight className="w-5 h-5" />
                            ) : (
                              <IconGlyph name={cat?.icon} className="w-5 h-5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {tx.title}
                              </p>
                              {tx.person_name && (
                                <button
                                  type="button"
                                  onClick={() => setPersonFilter(tx.person_name)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium hover:bg-emerald-100 dark:hover:bg-emerald-500/25"
                                >
                                  <User className="w-3 h-3" />
                                  {tx.person_name}
                                </button>
                              )}
                              {tx.receipt_url && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewReceipt(tx.receipt_url)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[11px] font-medium"
                                >
                                  <ImageIcon className="w-3 h-3" />
                                  ใบเสร็จ
                                </button>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {tx.type === "transfer"
                                ? `โอนเงิน: ${acc?.name || "-"} → ${toAcc?.name || "-"}`
                                : `${cat?.name || "ไม่ระบุ"} • ${acc?.name || "-"}`}
                            </p>
                            {tx.note && (
                              <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 line-clamp-1">
                                {tx.note}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 pl-13 sm:pl-0">
                          <p
                            className={`text-base font-bold tabular-nums ${
                              tx.type === "income"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : tx.type === "expense"
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-blue-600 dark:text-blue-400"
                            }`}
                          >
                            {tx.type === "income" ? "+" : tx.type === "expense" ? "-" : ""}
                            {formatTHB(tx.amount)}
                          </p>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingTx(tx)}
                              aria-label="แก้ไขรายการ"
                              className="p-2 rounded-xl text-slate-500 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-500/15 dark:hover:text-blue-400"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingTx(tx)}
                              aria-label="ลบรายการ"
                              className="p-2 rounded-xl text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {editingTx && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setEditingTx(null)}
        >
          <div
            className="w-full sm:max-w-2xl bg-slate-50 dark:bg-slate-950 rounded-t-3xl sm:rounded-3xl p-5 max-h-[90dvh] overflow-y-auto border border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                แก้ไขรายการธุรกรรม
              </h2>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="p-2 rounded-xl bg-slate-200/70 dark:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <TransactionForm
              initialTx={editingTx}
              onSuccess={() => setEditingTx(null)}
              onCancel={() => setEditingTx(null)}
            />
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingTx && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDeletingTx(null)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              ยืนยันการลบรายการ?
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
              ลบ “{deletingTx.title}” ({formatTHB(deletingTx.amount)}) ยอดเงินในบัญชีที่เกี่ยวข้องจะถูกคำนวณคืนอัตโนมัติ
            </p>
            <div className="flex gap-2.5 mt-5">
              <button
                type="button"
                onClick={() => setDeletingTx(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                {deleting ? "กำลังลบ..." : "ลบรายการ"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Image Lightbox */}
      {previewReceipt && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewReceipt(null)}
        >
          <div className="relative max-w-xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewReceipt(null)}
              className="absolute -top-12 right-0 p-2 rounded-full bg-white/20 text-white hover:bg-white/30"
            >
              <X className="w-5 h-5" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewReceipt}
              alt="รูปใบเสร็จ"
              className="w-full max-h-[80dvh] object-contain rounded-2xl bg-black"
            />
          </div>
        </div>
      )}
    </AppShell>
  );
}
