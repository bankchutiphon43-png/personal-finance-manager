import type { AccountType, CategoryType } from "@/types/finance";

export const DEFAULT_INCOME_CATEGORIES: Array<{
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}> = [
  { name: "เงินเดือน", type: "income", icon: "briefcase", color: "#059669" },
  { name: "OT", type: "income", icon: "clock", color: "#0D9488" },
  { name: "โบนัส", type: "income", icon: "gift", color: "#10B981" },
  { name: "รายได้เสริม", type: "income", icon: "sparkles", color: "#2563EB" },
  { name: "อื่น ๆ", type: "income", icon: "plus-circle", color: "#64748B" },
];

export const DEFAULT_EXPENSE_CATEGORIES: Array<{
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}> = [
  { name: "อาหาร", type: "expense", icon: "utensils", color: "#F97316" },
  { name: "เดินทาง", type: "expense", icon: "car", color: "#2563EB" },
  { name: "ที่พัก", type: "expense", icon: "home", color: "#4F46E5" },
  { name: "ค่าน้ำ / ค่าไฟ", type: "expense", icon: "zap", color: "#EAB308" },
  { name: "โทรศัพท์ / อินเทอร์เน็ต", type: "expense", icon: "wifi", color: "#0EA5E9" },
  { name: "ช้อปปิ้ง", type: "expense", icon: "shopping-bag", color: "#EC4899" },
  { name: "สุขภาพ", type: "expense", icon: "heart-pulse", color: "#EF4444" },
  { name: "บันเทิง", type: "expense", icon: "film", color: "#8B5CF6" },
  { name: "หนี้สิน", type: "expense", icon: "credit-card", color: "#DC2626" },
  { name: "อื่น ๆ", type: "expense", icon: "more-horizontal", color: "#64748B" },
];

export const ACCOUNT_TYPE_META: Record<
  AccountType,
  { label: string; icon: string; defaultColor: string; description: string }
> = {
  cash: {
    label: "เงินสด",
    icon: "banknote",
    defaultColor: "#059669",
    description: "เงินสดในกระเป๋าสตางค์",
  },
  bank: {
    label: "บัญชีธนาคาร",
    icon: "landmark",
    defaultColor: "#2563EB",
    description: "บัญชีออมทรัพย์หรือกระแสรายวัน",
  },
  ewallet: {
    label: "E-Wallet",
    icon: "smartphone",
    defaultColor: "#0EA5E9",
    description: "TrueMoney, ShopeePay, PromptPay Wallet",
  },
  savings: {
    label: "บัญชีเงินออม",
    icon: "piggy-bank",
    defaultColor: "#10B981",
    description: "บัญชีเงินฝากประจำหรือบัญชีแยกออม",
  },
};

export const COLOR_PALETTE = [
  "#2563EB",
  "#059669",
  "#0EA5E9",
  "#10B981",
  "#4F46E5",
  "#F97316",
  "#EAB308",
  "#EC4899",
  "#EF4444",
  "#8B5CF6",
  "#0D9488",
  "#64748B",
];

export const ICON_OPTIONS = [
  "wallet",
  "banknote",
  "landmark",
  "smartphone",
  "piggy-bank",
  "utensils",
  "car",
  "home",
  "zap",
  "wifi",
  "shopping-bag",
  "heart-pulse",
  "film",
  "credit-card",
  "briefcase",
  "clock",
  "gift",
  "sparkles",
  "coffee",
  "graduation-cap",
  "plane",
  "shield",
  "tag",
  "more-horizontal",
];
