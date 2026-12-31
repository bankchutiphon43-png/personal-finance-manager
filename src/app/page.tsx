"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  PiggyBank,
  Plus,
  RotateCcw,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/AppShell";
import { useFinance } from "@/components/FinanceProvider";
import { IconGlyph } from "@/components/IconGlyph";
import {
  formatTHB,
  formatThaiDate,
  formatThaiMonth,
  getCurrentMonthISO,
  percentChange,
  shiftMonth,
} from "@/lib/format";
import { getMonthBillsWithSync } from "@/lib/bill-sync";

function DeltaBadge({
  current,
  previous,
  invertGood = false,
}: {
  current: number;
  previous: number;
  invertGood?: boolean;
}) {
  const pct = percentChange(current, previous);
  if (pct === null) {
    return (
      <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
        ไม่มีข้อมูลเดือนก่อน
      </span>
    );
  }
  const isUp = pct > 0;
  const isGood = invertGood ? pct <= 0 : pct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${
        isGood
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-rose-600 dark:text-rose-400"
      }`}
    >
      {isUp ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
      {isUp ? "+" : ""}
      {pct.toFixed(1)}% เทียบเดือนก่อน
    </span>
  );
}

export default function DashboardPage() {
  const {
    user,
    accounts,
    transactions,
    savingsGoals,
    monthlyBills,
    accountMap,
    categoryMap,
    resolvedDark,
  } = useFinance();

  const actualCurrentMonth = getCurrentMonthISO();
  const [selectedMonth, setSelectedMonth] = useState(actualCurrentMonth);
  const prevMonth = shiftMonth(selectedMonth, -1);
  const isCurrentMonth = selectedMonth === actualCurrentMonth;

  const availableMonths = useMemo(() => {
    const set = new Set<string>([actualCurrentMonth, selectedMonth]);
    for (let i = 1; i <= 12; i++) {
      set.add(shiftMonth(actualCurrentMonth, -i));
    }
    for (const tx of transactions) {
      const ym = tx.transaction_date?.slice(0, 7);
      if (ym && /^\d{4}-\d{2}$/.test(ym)) set.add(ym);
    }
    for (const b of monthlyBills) {
      if (b.month && /^\d{4}-\d{2}$/.test(b.month)) set.add(b.month);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [actualCurrentMonth, selectedMonth, transactions, monthlyBills]);

  const monthBillsSummary = useMemo(() => {
    const enriched = getMonthBillsWithSync(monthlyBills, transactions, selectedMonth);
    const unpaid = enriched.filter((x) => !x.effectivePaid).map((x) => x.bill);
    const paid = enriched.filter((x) => x.effectivePaid).map((x) => x.bill);
    const totalDue = enriched.reduce((s, x) => s + x.bill.amount, 0);
    const paidTotal = paid.reduce((s, b) => s + b.amount, 0);
    const remainingTotal = unpaid.reduce((s, b) => s + b.amount, 0);
    const pct = totalDue > 0 ? Math.min(100, (paidTotal / totalDue) * 100) : 0;
    return {
      bills: enriched.map((x) => x.bill),
      unpaid,
      paid,
      totalDue,
      paidTotal,
      remainingTotal,
      pct,
    };
  }, [monthlyBills, transactions, selectedMonth]);

  const metrics = useMemo(() => {
    const totalBalance = accounts.reduce((sum, a) => sum + a.balance, 0);
    const savingsAccountsTotal = accounts
      .filter((a) => a.type === "savings")
      .reduce((sum, a) => sum + a.balance, 0);
    const goalsTotal = savingsGoals.reduce((sum, g) => sum + g.current_amount, 0);
    const totalSavings = savingsAccountsTotal + goalsTotal;

    let thisIncome = 0;
    let thisExpense = 0;
    let prevIncome = 0;
    let prevExpense = 0;

    const categoryTotals = new Map<string, number>();

    for (const tx of transactions) {
      // Transfers MUST NOT be counted as income or expense
      if (tx.type === "transfer") continue;
      const ym = tx.transaction_date.slice(0, 7);
      if (ym === selectedMonth) {
        if (tx.type === "income") thisIncome += tx.amount;
        if (tx.type === "expense") {
          thisExpense += tx.amount;
          const key = tx.category_id || "__uncategorized__";
          categoryTotals.set(key, (categoryTotals.get(key) ?? 0) + tx.amount);
        }
      } else if (ym === prevMonth) {
        if (tx.type === "income") prevIncome += tx.amount;
        if (tx.type === "expense") prevExpense += tx.amount;
      }
    }

    const categoryBreakdown = Array.from(categoryTotals.entries())
      .map(([catId, value]) => {
        const cat = categoryMap.get(catId);
        return {
          id: catId,
          name: cat?.name || "ไม่ระบุหมวดหมู่",
          color: cat?.color || "#64748B",
          icon: cat?.icon || "tag",
          value,
          percent: thisExpense > 0 ? (value / thisExpense) * 100 : 0,
        };
      })
      .sort((a, b) => b.value - a.value);

    // 6-Month Bar Chart Data (ending at selectedMonth)
    const sixMonths = Array.from({ length: 6 }, (_, idx) => shiftMonth(selectedMonth, idx - 5));
    const monthlySeries = sixMonths.map((ym) => {
      let income = 0;
      let expense = 0;
      for (const tx of transactions) {
        if (tx.type === "transfer") continue;
        if (tx.transaction_date.slice(0, 7) !== ym) continue;
        if (tx.type === "income") income += tx.amount;
        if (tx.type === "expense") expense += tx.amount;
      }
      return {
        ym,
        label: formatThaiMonth(ym, "short"),
        รายรับ: income,
        รายจ่าย: expense,
      };
    });

    return {
      totalBalance,
      totalSavings,
      thisIncome,
      thisExpense,
      thisNet: thisIncome - thisExpense,
      prevIncome,
      prevExpense,
      prevNet: prevIncome - prevExpense,
      categoryBreakdown,
      monthlySeries,
    };
  }, [accounts, savingsGoals, transactions, selectedMonth, prevMonth, categoryMap]);

  const recentTransactions = useMemo(() => {
    if (isCurrentMonth) return transactions.slice(0, 30);
    return transactions.filter((tx) => tx.transaction_date.slice(0, 7) === selectedMonth);
  }, [transactions, isCurrentMonth, selectedMonth]);

  return (
    <AppShell
      title="ภาพรวมการเงิน"
      subtitle={`สวัสดีคุณ ${user?.full_name || ""} • ประจำเดือน${formatThaiMonth(selectedMonth)}`}
      headerAction={
        <Link
          href="/add"
          className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          เพิ่มรายการ
        </Link>
      }
    >
      <div className="space-y-5">
        {/* Month Selector Bar for Browsing Historical Months */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-1 shadow-xs w-full sm:w-auto justify-between sm:justify-start">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
              aria-label="เดือนก่อนหน้า"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden xs:inline sm:inline">เดือนก่อน</span>
            </button>

            <div className="relative inline-flex items-center">
              <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 absolute left-2.5 pointer-events-none" />
              <select
                aria-label="เลือกเดือนที่ต้องการดูข้อมูล"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="appearance-none bg-transparent pl-8 pr-6 py-1.5 rounded-xl text-xs sm:text-sm font-bold text-slate-900 dark:text-white cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              >
                {availableMonths.map((ym) => (
                  <option key={ym} value={ym} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {formatThaiMonth(ym)}
                    {ym === actualCurrentMonth ? " (เดือนนี้)" : ""}
                  </option>
                ))}
              </select>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 rotate-90 absolute right-1.5 pointer-events-none" />
            </div>

            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
              aria-label="เดือนถัดไป"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
            >
              <span className="hidden xs:inline sm:inline">เดือนถัดไป</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {!isCurrentMonth && (
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] font-semibold">
                กำลังดูข้อมูลเดือน{formatThaiMonth(selectedMonth, "short")}
              </span>
              <button
                type="button"
                onClick={() => setSelectedMonth(actualCurrentMonth)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 text-xs font-semibold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                กลับเดือนนี้
              </button>
            </div>
          )}
        </div>

        {/* Hero Net Balance Banner */}
        <section className="rounded-3xl bg-gradient-to-br from-blue-600 via-blue-700 to-emerald-600 p-6 sm:p-7 text-white shadow-lg shadow-blue-600/20">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
            <div>
              <p className="text-xs sm:text-sm text-blue-100 font-medium">
                ยอดเงินคงเหลือทั้งหมด ({accounts.length} บัญชี)
              </p>
              <p className="text-3xl sm:text-4xl font-bold tabular-nums tracking-tight mt-1.5">
                {formatTHB(metrics.totalBalance)}
              </p>
              <p className="text-xs text-blue-100/90 mt-2">
                ประจำเดือน{formatThaiMonth(selectedMonth)} • สกุลเงิน THB (฿)
              </p>
            </div>

            <div className="grid grid-cols-3 sm:flex gap-2">
              <Link
                href="/add?type=expense"
                className="flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-sm text-xs sm:text-sm font-semibold transition-colors"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>รายจ่าย</span>
              </Link>
              <Link
                href="/add?type=income"
                className="flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-sm text-xs sm:text-sm font-semibold transition-colors"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>รายรับ</span>
              </Link>
              <Link
                href="/add?type=transfer"
                className="flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-sm text-xs sm:text-sm font-semibold transition-colors"
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span>โอนเงิน</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Empty Onboarding Helper if user has no accounts yet */}
        {accounts.length === 0 && (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/30 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Wallet className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  เริ่มต้นใช้งานใน 1 นาที
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  เพิ่มบัญชีเงินสดหรือบัญชีธนาคารของคุณ เพื่อเริ่มบันทึกรายรับ–รายจ่ายจริงทันที
                </p>
              </div>
            </div>
            <Link
              href="/accounts"
              className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shrink-0"
            >
              สร้างบัญชีแรก
            </Link>
          </div>
        )}

        {/* 4 Summary KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {isCurrentMonth ? "รายรับเดือนนี้" : `รายรับ (${formatThaiMonth(selectedMonth, "short")})`}
              </span>
              <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <ArrowDownLeft className="w-4 h-4" />
              </span>
            </div>
            <p className="text-lg sm:text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatTHB(metrics.thisIncome)}
            </p>
            <div className="mt-1.5">
              <DeltaBadge current={metrics.thisIncome} previous={metrics.prevIncome} />
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {isCurrentMonth ? "รายจ่ายเดือนนี้" : `รายจ่าย (${formatThaiMonth(selectedMonth, "short")})`}
              </span>
              <span className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <ArrowUpRight className="w-4 h-4" />
              </span>
            </div>
            <p className="text-lg sm:text-xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
              {formatTHB(metrics.thisExpense)}
            </p>
            <div className="mt-1.5">
              <DeltaBadge
                current={metrics.thisExpense}
                previous={metrics.prevExpense}
                invertGood
              />
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                เงินออมรวม
              </span>
              <span className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <PiggyBank className="w-4 h-4" />
              </span>
            </div>
            <p className="text-lg sm:text-xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
              {formatTHB(metrics.totalSavings)}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1.5">
              {savingsGoals.length} เป้าหมายการออม
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                กระแสเงินสดสุทธิ
              </span>
              <span className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </span>
            </div>
            <p
              className={`text-lg sm:text-xl font-bold tabular-nums ${
                metrics.thisNet >= 0
                  ? "text-slate-900 dark:text-white"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {formatTHB(metrics.thisNet, { signed: true })}
            </p>
            <div className="mt-1.5">
              <DeltaBadge current={metrics.thisNet} previous={metrics.prevNet} />
            </div>
          </div>
        </section>

        {/* Monthly Bills Summary Widget (Standalone Checklist) */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>
                  {isCurrentMonth
                    ? `รายการที่ต้องจ่ายเดือนนี้ (${formatThaiMonth(selectedMonth, "short")})`
                    : `รายการที่ต้องจ่าย (${formatThaiMonth(selectedMonth, "short")})`}
                </span>
                {monthBillsSummary.unpaid.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
                    ค้าง {monthBillsSummary.unpaid.length}
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {monthBillsSummary.bills.length === 0
                  ? `เช็กลิสต์บิลที่ต้องจ่ายในเดือน${formatThaiMonth(selectedMonth)} (แยกอิสระจากรายรับ–รายจ่าย)`
                  : `เช็กจ่ายแล้ว ${monthBillsSummary.paid.length}/${monthBillsSummary.bills.length} รายการ (ไม่หักยอดบัญชี)`}
              </p>
            </div>
            <Link
              href={`/bills?month=${encodeURIComponent(selectedMonth)}`}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5"
            >
              จัดการทั้งหมด <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {monthBillsSummary.bills.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ยังไม่มีรายการที่ต้องจ่ายในเดือน{formatThaiMonth(selectedMonth)} เช่น ค่าเช่า ค่าไฟ ค่าเน็ต ผ่อนชำระ
              </p>
              <Link
                href={`/bills?month=${encodeURIComponent(selectedMonth)}`}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shrink-0 self-start sm:self-auto"
              >
                + สร้างรายการที่ต้องจ่าย
              </Link>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 px-3 py-2.5">
                  <p className="text-[11px] text-slate-500">ต้องจ่ายรวม</p>
                  <p className="text-xs sm:text-sm font-bold tabular-nums mt-0.5">
                    {formatTHB(monthBillsSummary.totalDue)}
                  </p>
                </div>
                <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 px-3 py-2.5">
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">จ่ายแล้ว</p>
                  <p className="text-xs sm:text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {formatTHB(monthBillsSummary.paidTotal)}
                  </p>
                </div>
                <div className="rounded-2xl bg-rose-50/70 dark:bg-rose-500/10 px-3 py-2.5">
                  <p className="text-[11px] text-rose-700 dark:text-rose-300">คงเหลือต้องจ่าย</p>
                  <p className="text-xs sm:text-sm font-bold tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
                    {formatTHB(monthBillsSummary.remainingTotal)}
                  </p>
                </div>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all"
                  style={{ width: `${monthBillsSummary.pct}%` }}
                />
              </div>
              {monthBillsSummary.unpaid.length > 0 ? (
                <div className="space-y-2">
                  <div className="max-h-[268px] overflow-y-auto custom-scrollbar pr-2 divide-y divide-slate-100 dark:divide-slate-800">
                    {monthBillsSummary.unpaid.map((b) => (
                      <div key={b.id} className="py-2.5 flex items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 shrink-0" />
                            <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {b.title}
                            </p>
                            {(b.due_date || b.due_day) && (
                              <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-[10px] font-semibold">
                                {b.due_date ? formatThaiDate(b.due_date) : `วันที่ ${b.due_day}`}
                              </span>
                            )}
                          </div>
                          {b.person_name && (
                            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                              จ่ายให้: {b.person_name}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs sm:text-sm font-bold tabular-nums text-rose-600 dark:text-rose-400">
                            {formatTHB(b.amount)}
                          </span>
                          <Link
                            href={`/bills?month=${encodeURIComponent(selectedMonth)}`}
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                          >
                            ✓ เช็กจ่าย
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                  {monthBillsSummary.unpaid.length > 4 && (
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center">
                      เลื่อนขึ้น–ลงเพื่อดูรายการค้างจ่ายทั้งหมด {monthBillsSummary.unpaid.length} รายการ
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 text-center py-1">
                  เช็กจ่ายครบทุกรายการในเดือน{formatThaiMonth(selectedMonth, "short")}เรียบร้อยแล้ว!
                </p>
              )}
            </>
          )}
        </section>

        {/* Charts Row: 6-Month Bar Chart + Expense Breakdown Donut */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {isCurrentMonth
                    ? "เปรียบเทียบรายรับและรายจ่าย (6 เดือนล่าสุด)"
                    : `เปรียบเทียบรายรับและรายจ่าย (6 เดือนถึง ${formatThaiMonth(selectedMonth, "short")})`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  ไม่นับรวมรายการโอนเงินระหว่างบัญชี
                </p>
              </div>
              <Link
                href="/reports"
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5"
              >
                ดูรายงาน <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.monthlySeries} barGap={6}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={resolvedDark ? "#1E293B" : "#E2E8F0"}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: resolvedDark ? "#94A3B8" : "#64748B" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: resolvedDark ? "#94A3B8" : "#64748B" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) =>
                      v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)
                    }
                    width={42}
                  />
                  <Tooltip
                    formatter={(value: number) => formatTHB(value)}
                    contentStyle={{
                      borderRadius: "14px",
                      border: resolvedDark ? "1px solid #334155" : "1px solid #E2E8F0",
                      backgroundColor: resolvedDark ? "#0F172A" : "#FFFFFF",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="รายรับ" fill="#10B981" radius={[8, 8, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="รายจ่าย" fill="#2563EB" radius={[8, 8, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-1">
              {isCurrentMonth
                ? "สัดส่วนค่าใช้จ่ายเดือนนี้"
                : `สัดส่วนค่าใช้จ่าย (${formatThaiMonth(selectedMonth, "short")})`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {formatThaiMonth(selectedMonth)}
            </p>
            {metrics.categoryBreakdown.length === 0 ? (
              <div className="h-56 flex flex-col items-center justify-center text-center text-slate-400 dark:text-slate-500">
                <p className="text-sm font-medium">
                  ยังไม่มีรายจ่ายในเดือน{formatThaiMonth(selectedMonth, "short")}
                </p>
                <Link
                  href="/add?type=expense"
                  className="mt-2 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  + บันทึกรายจ่ายแรก
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 items-center">
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={metrics.categoryBreakdown}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={78}
                        paddingAngle={3}
                      >
                        {metrics.categoryBreakdown.map((entry) => (
                          <Cell key={entry.id} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: number) => formatTHB(value)}
                        contentStyle={{
                          borderRadius: "12px",
                          border: resolvedDark ? "1px solid #334155" : "1px solid #E2E8F0",
                          backgroundColor: resolvedDark ? "#0F172A" : "#FFFFFF",
                          fontSize: "12px",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2 max-h-40 overflow-y-auto custom-scrollbar pr-2">
                  {metrics.categoryBreakdown.map((item) => (
                    <div key={item.id} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="text-slate-700 dark:text-slate-200 truncate">
                          {item.name}
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-white shrink-0 ml-2">
                        {item.percent.toFixed(0)}% ({formatTHB(item.value)})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Bottom Row: Category Summary + MoM Comparison + Recent Transactions */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Category Expense Breakdown & Previous Month Comparison */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-4">
                เปรียบเทียบกับเดือนก่อน ({formatThaiMonth(prevMonth, "short")})
              </h2>
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-400">รายรับ</span>
                  <div className="text-right">
                    <p className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatTHB(metrics.thisIncome)}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      เดือนก่อน {formatTHB(metrics.prevIncome)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-600 dark:text-slate-400">รายจ่าย</span>
                  <div className="text-right">
                    <p className="font-bold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatTHB(metrics.thisExpense)}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      เดือนก่อน {formatTHB(metrics.prevExpense)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    คงเหลือสุทธิ
                  </span>
                  <div className="text-right">
                    <p className="font-bold tabular-nums text-blue-600 dark:text-blue-400">
                      {formatTHB(metrics.thisNet, { signed: true })}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      เดือนก่อน {formatTHB(metrics.prevNet, { signed: true })}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  สรุปค่าใช้จ่ายตามหมวดหมู่
                </h2>
                <Link
                  href="/budgets"
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  ตั้งงบประมาณ
                </Link>
              </div>
              {metrics.categoryBreakdown.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-500 py-4 text-center">
                  ยังไม่มีข้อมูลค่าใช้จ่ายในเดือน{formatThaiMonth(selectedMonth, "short")}
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="space-y-3 max-h-[260px] overflow-y-auto custom-scrollbar pr-2">
                    {metrics.categoryBreakdown.map((item) => (
                      <div key={item.id} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-6 h-6 rounded-lg flex items-center justify-center text-white shrink-0"
                              style={{ backgroundColor: item.color }}
                            >
                              <IconGlyph name={item.icon} className="w-3.5 h-3.5" />
                            </span>
                            <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                              {item.name}
                            </span>
                          </div>
                          <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                            {formatTHB(item.value)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.min(100, item.percent)}%`,
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  {metrics.categoryBreakdown.length > 5 && (
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center">
                      เลื่อนขึ้น–ลงเพื่อดูครบทั้งหมด {metrics.categoryBreakdown.length} หมวดหมู่
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Recent Transactions */}
          <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                {isCurrentMonth
                  ? "รายการธุรกรรมล่าสุด"
                  : `รายการธุรกรรม (${formatThaiMonth(selectedMonth, "short")})`}
              </h2>
              <Link
                href="/transactions"
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5"
              >
                ดูทั้งหมด <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {recentTransactions.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
                  {isCurrentMonth
                    ? "ยังไม่มีรายการธุรกรรม"
                    : `ไม่มีรายการธุรกรรมในเดือน${formatThaiMonth(selectedMonth)}`}
                </p>
                <Link
                  href="/add"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                >
                  <Plus className="w-4 h-4" />
                  บันทึกรายการแรก
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="max-h-[380px] overflow-y-auto custom-scrollbar pr-2 divide-y divide-slate-100 dark:divide-slate-800">
                  {recentTransactions.map((tx) => {
                    const cat = tx.category_id ? categoryMap.get(tx.category_id) : null;
                    const acc = accountMap.get(tx.account_id);
                    const toAcc = tx.to_account_id ? accountMap.get(tx.to_account_id) : null;
                    return (
                      <div
                        key={tx.id}
                        className="py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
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
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {tx.title}
                              </p>
                              {tx.person_name && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  {tx.person_name}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {formatThaiDate(tx.transaction_date)} •{" "}
                              {tx.type === "transfer"
                                ? `${acc?.name || "-"} → ${toAcc?.name || "-"}`
                                : `${cat?.name || "ไม่ระบุ"} • ${acc?.name || "-"}`}
                            </p>
                          </div>
                        </div>
                        <p
                          className={`text-sm font-bold tabular-nums shrink-0 ${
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
                      </div>
                    );
                  })}
                </div>
                {recentTransactions.length > 5 && (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center">
                    เลื่อนขึ้น–ลงเพื่อดู
                    {isCurrentMonth
                      ? `รายการล่าสุด ${recentTransactions.length} รายการ`
                      : `รายการเดือน${formatThaiMonth(selectedMonth, "short")} ทั้งหมด ${recentTransactions.length} รายการ`}
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
