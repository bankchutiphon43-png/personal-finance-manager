"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
} from "lucide-react";
import {
  Area,
  AreaChart,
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
import { exportTransactionsToCSV, exportTransactionsToExcel } from "@/lib/export";
import {
  formatTHB,
  formatThaiDate,
  formatThaiMonth,
  formatThaiYear,
  getTodayISO,
} from "@/lib/format";

type ReportPeriod = "daily" | "weekly" | "monthly" | "yearly";

function addDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
    dt.getDate()
  ).padStart(2, "0")}`;
}

function getWeekBounds(anchorIso: string): { start: string; end: string; days: string[] } {
  const [y, m, d] = anchorIso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = (dt.getDay() + 6) % 7; // Monday = 0
  const start = addDays(anchorIso, -dow);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return { start, end: days[6], days };
}

export default function ReportsPage() {
  const { transactions, accountMap, categoryMap, resolvedDark, notify } = useFinance();

  const [period, setPeriod] = useState<ReportPeriod>("monthly");
  const [anchorDate, setAnchorDate] = useState<string>(getTodayISO());

  const navigate = (dir: -1 | 1) => {
    const [y, m, d] = anchorDate.split("-").map(Number);
    if (period === "daily") {
      setAnchorDate(addDays(anchorDate, dir));
    } else if (period === "weekly") {
      setAnchorDate(addDays(anchorDate, dir * 7));
    } else if (period === "monthly") {
      const dt = new Date(y, m - 1 + dir, 1);
      setAnchorDate(
        `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-01`
      );
    } else {
      setAnchorDate(`${y + dir}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    }
  };

  const report = useMemo(() => {
    const [y, m] = anchorDate.split("-").map(Number);
    let start = anchorDate;
    let end = anchorDate;
    let periodLabel = formatThaiDate(anchorDate, "full");

    if (period === "weekly") {
      const w = getWeekBounds(anchorDate);
      start = w.start;
      end = w.end;
      periodLabel = `${formatThaiDate(start)} – ${formatThaiDate(end)}`;
    } else if (period === "monthly") {
      const lastDay = new Date(y, m, 0).getDate();
      const ym = `${y}-${String(m).padStart(2, "0")}`;
      start = `${ym}-01`;
      end = `${ym}-${String(lastDay).padStart(2, "0")}`;
      periodLabel = formatThaiMonth(ym);
    } else if (period === "yearly") {
      start = `${y}-01-01`;
      end = `${y}-12-31`;
      periodLabel = `ประจำปี ${formatThaiYear(y)}`;
    }

    const scopedTx = transactions.filter(
      (tx) => tx.transaction_date >= start && tx.transaction_date <= end
    );

    let income = 0;
    let expense = 0;
    const catTotals = new Map<string, number>();

    for (const tx of scopedTx) {
      if (tx.type === "transfer") continue; // never count transfers
      if (tx.type === "income") income += tx.amount;
      if (tx.type === "expense") {
        expense += tx.amount;
        const k = tx.category_id || "__none__";
        catTotals.set(k, (catTotals.get(k) ?? 0) + tx.amount);
      }
    }

    // Build Chart Buckets
    const chartData: Array<{ label: string; รายรับ: number; รายจ่าย: number }> = [];

    if (period === "daily") {
      // Show 7 days ending on anchorDate so trends are visible even on daily report
      for (let i = -6; i <= 0; i++) {
        const dayIso = addDays(anchorDate, i);
        let inc = 0;
        let exp = 0;
        for (const tx of transactions) {
          if (tx.type === "transfer" || tx.transaction_date !== dayIso) continue;
          if (tx.type === "income") inc += tx.amount;
          if (tx.type === "expense") exp += tx.amount;
        }
        chartData.push({ label: dayIso.slice(8, 10) + "/" + dayIso.slice(5, 7), รายรับ: inc, รายจ่าย: exp });
      }
    } else if (period === "weekly") {
      const w = getWeekBounds(anchorDate);
      const dayLabels = ["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."];
      w.days.forEach((dayIso, idx) => {
        let inc = 0;
        let exp = 0;
        for (const tx of scopedTx) {
          if (tx.type === "transfer" || tx.transaction_date !== dayIso) continue;
          if (tx.type === "income") inc += tx.amount;
          if (tx.type === "expense") exp += tx.amount;
        }
        chartData.push({ label: `${dayLabels[idx]} ${Number(dayIso.slice(8))}`, รายรับ: inc, รายจ่าย: exp });
      });
    } else if (period === "monthly") {
      const lastDay = new Date(y, m, 0).getDate();
      for (let day = 1; day <= lastDay; day++) {
        const dayIso = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        let inc = 0;
        let exp = 0;
        for (const tx of scopedTx) {
          if (tx.type === "transfer" || tx.transaction_date !== dayIso) continue;
          if (tx.type === "income") inc += tx.amount;
          if (tx.type === "expense") exp += tx.amount;
        }
        chartData.push({ label: String(day), รายรับ: inc, รายจ่าย: exp });
      }
    } else {
      for (let mo = 1; mo <= 12; mo++) {
        const ym = `${y}-${String(mo).padStart(2, "0")}`;
        let inc = 0;
        let exp = 0;
        for (const tx of scopedTx) {
          if (tx.type === "transfer" || tx.transaction_date.slice(0, 7) !== ym) continue;
          if (tx.type === "income") inc += tx.amount;
          if (tx.type === "expense") exp += tx.amount;
        }
        chartData.push({ label: formatThaiMonth(ym, "short").split(" ")[0], รายรับ: inc, รายจ่าย: exp });
      }
    }

    const categoriesBreakdown = Array.from(catTotals.entries())
      .map(([id, value]) => {
        const cat = categoryMap.get(id);
        return {
          id,
          name: cat?.name || "ไม่ระบุหมวดหมู่",
          color: cat?.color || "#64748B",
          icon: cat?.icon || "tag",
          value,
          percent: expense > 0 ? (value / expense) * 100 : 0,
        };
      })
      .sort((a, b) => b.value - a.value);

    const personMap = new Map<string, { income: number; expense: number; count: number }>();
    for (const tx of scopedTx) {
      const p = tx.person_name?.trim();
      if (!p) continue;
      const cur = personMap.get(p) ?? { income: 0, expense: 0, count: 0 };
      if (tx.type === "income") cur.income += tx.amount;
      if (tx.type === "expense") cur.expense += tx.amount;
      cur.count += 1;
      personMap.set(p, cur);
    }
    const personBreakdown = Array.from(personMap.entries())
      .map(([name, stats]) => ({
        name,
        ...stats,
        net: stats.income - stats.expense,
      }))
      .sort((a, b) => b.income + b.expense - (a.income + a.expense));

    const savingsRate = income > 0 ? ((income - expense) / income) * 100 : 0;

    return {
      periodLabel,
      start,
      end,
      scopedTx,
      income,
      expense,
      net: income - expense,
      savingsRate,
      chartData,
      categoriesBreakdown,
      personBreakdown,
    };
  }, [transactions, period, anchorDate, categoryMap]);

  const handleExportCSV = () => {
    exportTransactionsToCSV(
      report.scopedTx,
      accountMap,
      categoryMap,
      `moneyflow-${period}-${report.start}.csv`
    );
    notify("ดาวน์โหลดไฟล์ CSV เรียบร้อยแล้ว");
  };

  const handleExportExcel = () => {
    exportTransactionsToExcel(
      report.scopedTx,
      accountMap,
      categoryMap,
      {
        periodLabel: report.periodLabel,
        income: report.income,
        expense: report.expense,
        net: report.net,
      },
      `moneyflow-${period}-${report.start}.xlsx`
    );
    notify("ดาวน์โหลดไฟล์ Excel (.xlsx) เรียบร้อยแล้ว");
  };

  const handleExportPDF = () => {
    window.print();
  };

  return (
    <AppShell
      title="รายงานการเงิน"
      subtitle="วิเคราะห์รายรับ รายจ่าย แนวโน้ม และส่งออกรายงาน Excel / CSV / PDF"
    >
      <div className="space-y-5">
        {/* Print-only report title */}
        <div className="hidden print-only mb-4 border-b pb-3">
          <h1 className="text-xl font-bold">รายงานสรุปการเงินส่วนตัว (MoneyFlow)</h1>
          <p className="text-sm text-slate-600">ช่วงเวลา: {report.periodLabel}</p>
        </div>

        {/* Period Tabs + Export Buttons */}
        <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800">
            {(
              [
                { key: "daily", label: "รายวัน" },
                { key: "weekly", label: "รายสัปดาห์" },
                { key: "monthly", label: "รายเดือน" },
                { key: "yearly", label: "รายปี" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setPeriod(tab.key)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold transition-all ${
                  period === tab.key
                    ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              className="flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
            >
              <Printer className="w-4 h-4" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        {/* Date Navigator */}
        <div className="no-print flex items-center justify-between rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-4 py-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="ช่วงเวลาก่อนหน้า"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="text-center">
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {report.periodLabel}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {report.scopedTx.length} รายการธุรกรรม
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate(1)}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="ช่วงเวลาถัดไป"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 print-break-inside-avoid">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">รายรับรวม</p>
            <p className="text-lg sm:text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
              {formatTHB(report.income)}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">รายจ่ายรวม</p>
            <p className="text-lg sm:text-xl font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-1">
              {formatTHB(report.expense)}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">คงเหลือสุทธิ</p>
            <p
              className={`text-lg sm:text-xl font-bold tabular-nums mt-1 ${
                report.net >= 0
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {formatTHB(report.net, { signed: true })}
            </p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">อัตราการออมสุทธิ</p>
            <p className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
              {report.savingsRate.toFixed(1)}%
            </p>
          </div>
        </section>

        {/* Income vs Expense Comparison BarChart */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 print-break-inside-avoid">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-4">
            กราฟเปรียบเทียบรายรับเทียบรายจ่าย
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.chartData} barGap={4}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={resolvedDark ? "#1E293B" : "#E2E8F0"}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: resolvedDark ? "#94A3B8" : "#64748B" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: resolvedDark ? "#94A3B8" : "#64748B" }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                  tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v))}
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
                <Bar dataKey="รายรับ" fill="#10B981" radius={[6, 6, 0, 0]} maxBarSize={24} />
                <Bar dataKey="รายจ่าย" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Spending Trend AreaChart + Category PieChart */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 print-break-inside-avoid">
          <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-4">
              แนวโน้มการใช้เงิน (Spending Trend)
            </h2>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={report.chartData}>
                  <defs>
                    <linearGradient id="expenseTrend" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={resolvedDark ? "#1E293B" : "#E2E8F0"}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: resolvedDark ? "#94A3B8" : "#64748B" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: resolvedDark ? "#94A3B8" : "#64748B" }}
                    axisLine={false}
                    tickLine={false}
                    width={44}
                    tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v))}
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
                  <Area
                    type="monotone"
                    dataKey="รายจ่าย"
                    stroke="#2563EB"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#expenseTrend)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-4">
              วิเคราะห์ค่าใช้จ่ายตามหมวดหมู่
            </h2>
            {report.categoriesBreakdown.length === 0 ? (
              <div className="h-56 flex flex-col items-center justify-center text-slate-400 text-xs">
                <FileText className="w-8 h-8 mb-2 opacity-40" />
                ไม่มีรายจ่ายในช่วงเวลานี้
              </div>
            ) : (
              <>
                <div className="h-44 w-full mb-3">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={report.categoriesBreakdown}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={70}
                        paddingAngle={2}
                      >
                        {report.categoriesBreakdown.map((item) => (
                          <Cell key={item.id} fill={item.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value: number) => formatTHB(value)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2 max-h-44 overflow-y-auto custom-scrollbar pr-2">
                  {report.categoriesBreakdown.map((item) => (
                    <div key={item.id} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-6 h-6 rounded-lg flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: item.color }}
                        >
                          <IconGlyph name={item.icon} className="w-3.5 h-3.5" />
                        </span>
                        <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                          {item.name}
                        </span>
                      </div>
                      <span className="font-bold tabular-nums text-slate-900 dark:text-white ml-2">
                        {formatTHB(item.value)} ({item.percent.toFixed(1)}%)
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>

        {/* Person Breakdown Section */}
        {report.personBreakdown.length > 0 && (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 print-break-inside-avoid">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-4">
              สรุปตามผู้ที่เกี่ยวข้อง ({report.personBreakdown.length} คน)
            </h2>
            <div className="max-h-[340px] overflow-y-auto custom-scrollbar pr-1.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {report.personBreakdown.map((p) => (
                <div
                  key={p.name}
                  className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {p.name}
                    </span>
                    <span className="text-[11px] text-slate-500">{p.count} รายการ</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                    <div>
                      <p className="text-slate-400 text-[11px]">รายรับ</p>
                      <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatTHB(p.income)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-slate-400 text-[11px]">รายจ่าย</p>
                      <p className="font-semibold text-rose-600 dark:text-rose-400">
                        {formatTHB(p.expense)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
