const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

const THAI_MONTHS_FULL = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
];

const THAI_WEEKDAYS_SHORT = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

export function formatTHB(amount: number, options?: { compact?: boolean; signed?: boolean }): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);

  if (options?.compact && abs >= 1_000_000) {
    const val = (safe / 1_000_000).toFixed(2).replace(/\.00$/, "");
    return `฿${options.signed && safe > 0 ? "+" : ""}${val}M`;
  }

  const formatted = new Intl.NumberFormat("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);

  const prefix = safe < 0 ? "-฿" : options?.signed && safe > 0 ? "+฿" : "฿";
  return `${prefix}${formatted}`;
}

export function formatThaiDate(isoDate: string, style: "full" | "short" | "weekday" = "short"): string {
  if (!isoDate) return "-";
  const parts = isoDate.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return isoDate;
  const [y, m, d] = parts;
  const beYear = y + 543;
  if (style === "full") {
    return `${d} ${THAI_MONTHS_FULL[m - 1] ?? ""} ${beYear}`;
  }
  if (style === "weekday") {
    const dt = new Date(y, m - 1, d);
    const wd = THAI_WEEKDAYS_SHORT[dt.getDay()] ?? "";
    return `${wd} ${d} ${THAI_MONTHS_SHORT[m - 1] ?? ""} ${beYear}`;
  }
  return `${d} ${THAI_MONTHS_SHORT[m - 1] ?? ""} ${beYear}`;
}

export function formatThaiMonth(ym: string, style: "full" | "short" = "full"): string {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return ym;
  const beYear = y + 543;
  if (style === "short") {
    return `${THAI_MONTHS_SHORT[m - 1]} ${String(beYear).slice(-2)}`;
  }
  return `${THAI_MONTHS_FULL[m - 1]} ${beYear}`;
}

export function formatThaiYear(year: number): string {
  return `พ.ศ. ${year + 543}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthISO(): string {
  return getTodayISO().slice(0, 7);
}

export function shiftMonth(ym: string, deltaMonths: number): string {
  const [y, m] = ym.split("-").map(Number);
  const dt = new Date(y, m - 1 + deltaMonths, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

export function getMonthRange(ym: string): { start: string; end: string } {
  const [y, m] = ym.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    start: `${y}-${String(m).padStart(2, "0")}-01`,
    end: `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) {
    if (current === 0) return 0;
    return null;
  }
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
