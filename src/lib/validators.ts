import { z } from "zod";

const moneyAmount = z
  .number({ invalid_type_error: "กรุณาระบุจำนวนเงินเป็นตัวเลข" })
  .finite("จำนวนเงินไม่ถูกต้อง")
  .positive("จำนวนเงินต้องมากกว่า 0")
  .max(9999999999.99, "จำนวนเงินสูงเกินกำหนด")
  .refine((n) => Math.round(n * 100) === n * 100 || Number(n.toFixed(2)) === n, {
    message: "จำนวนเงินทศนิยมได้ไม่เกิน 2 ตำแหน่ง",
  });

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง (YYYY-MM-DD)");

const monthString = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "รูปแบบเดือนไม่ถูกต้อง (YYYY-MM)");

export const registerSchema = z.object({
  email: z.string().trim().email("กรุณากรอกอีเมลให้ถูกต้อง").max(160),
  password: z
    .string()
    .min(6, "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร")
    .max(128, "รหัสผ่านยาวเกินไป"),
  full_name: z
    .string()
    .trim()
    .min(1, "กรุณากรอกชื่อ-นามสกุล")
    .max(80, "ชื่อต้องไม่เกิน 80 ตัวอักษร"),
});

export const loginSchema = z.object({
  email: z.string().trim().email("กรุณากรอกอีเมลให้ถูกต้อง"),
  password: z.string().min(1, "กรุณากรอกรหัสผ่าน"),
});

export const accountSchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อบัญชี").max(80, "ชื่อบัญชียาวเกิน 80 ตัวอักษร"),
  type: z.enum(["cash", "bank", "ewallet", "savings"], {
    errorMap: () => ({ message: "กรุณาเลือกประเภทบัญชี" }),
  }),
  balance: z
    .number({ invalid_type_error: "ยอดเงินต้องเป็นตัวเลข" })
    .finite()
    .min(-999999999.99)
    .max(9999999999.99),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "รหัสสีไม่ถูกต้อง").default("#2563EB"),
  icon: z.string().trim().min(1).max(40).default("wallet"),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อหมวดหมู่").max(60, "ชื่อหมวดหมู่ยาวเกิน 60 ตัวอักษร"),
  type: z.enum(["income", "expense"]),
  icon: z.string().trim().min(1).max(40).default("tag"),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "รหัสสีไม่ถูกต้อง").default("#2563EB"),
});

export const transactionSchema = z
  .object({
    type: z.enum(["income", "expense", "transfer"]),
    title: z.string().trim().min(1, "กรุณากรอกชื่อรายการ").max(140, "ชื่อรายการยาวเกิน 140 ตัวอักษร"),
    amount: moneyAmount,
    transaction_date: dateString,
    category_id: z.string().nullable().optional(),
    account_id: z.string().min(1, "กรุณาเลือกบัญชี"),
    to_account_id: z.string().nullable().optional(),
    person_name: z
      .string()
      .trim()
      .max(100, "ชื่อผู้ที่เกี่ยวข้องยาวเกิน 100 ตัวอักษร")
      .default(""),
    note: z.string().max(500, "หมายเหตุยาวเกิน 500 ตัวอักษร").default(""),
    receipt_url: z.string().max(5000000, "ไฟล์รูปภาพมีขนาดใหญ่เกินไป").nullable().optional(),
    idempotency_key: z.string().max(120).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === "transfer") {
      if (!data.to_account_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["to_account_id"],
          message: "กรุณาเลือกบัญชีปลายทาง",
        });
      } else if (data.to_account_id === data.account_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["to_account_id"],
          message: "บัญชีต้นทางและบัญชีปลายทางต้องไม่ซ้ำกัน",
        });
      }
    } else {
      if (!data.category_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["category_id"],
          message: "กรุณาเลือกหมวดหมู่",
        });
      }
    }
  });

export const budgetSchema = z.object({
  category_id: z.string().nullable().optional(),
  month: monthString,
  amount: moneyAmount,
  alert_threshold: z.number().int().min(50).max(100).default(80),
});

export const savingsGoalSchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อเป้าหมายการออม").max(100),
  target_amount: moneyAmount,
  target_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .or(z.literal("")),
  linked_account_id: z.string().nullable().optional(),
  icon: z.string().trim().min(1).max(40).default("piggy-bank"),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#059669"),
});

export const savingsTransactionSchema = z.object({
  goal_id: z.string().min(1, "กรุณาเลือกเป้าหมายการออม"),
  account_id: z.string().nullable().optional(),
  amount: moneyAmount,
  type: z.enum(["deposit", "withdraw"]).default("deposit"),
  transaction_date: dateString,
  note: z.string().max(300).default(""),
});

export const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(1, "กรุณากรอกชื่อ").max(80).optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
});

export const titlePresetSchema = z.object({
  type: z.enum(["income", "expense", "transfer"]),
  title: z
    .string()
    .trim()
    .min(1, "กรุณากรอกชื่อรายการล่วงหน้า")
    .max(140, "ชื่อรายการยาวเกิน 140 ตัวอักษร"),
  default_amount: z
    .number({ invalid_type_error: "จำนวนเงินต้องเป็นตัวเลข" })
    .finite()
    .positive("จำนวนเงินต้องมากกว่า 0")
    .max(9999999999.99)
    .nullable()
    .optional(),
  category_id: z.string().nullable().optional(),
  person_name: z
    .string()
    .trim()
    .max(100, "ชื่อผู้ที่เกี่ยวข้องยาวเกิน 100 ตัวอักษร")
    .default(""),
});

export const debtSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "กรุณากรอกชื่อรายการหนี้สิน")
    .max(120, "ชื่อรายการหนี้สินยาวเกิน 120 ตัวอักษร"),
  type: z.enum(["credit_card", "installment", "loan", "personal", "other"]).default("credit_card"),
  creditor: z.string().trim().max(100, "ชื่อเจ้าหนี้ยาวเกิน 100 ตัวอักษร").default(""),
  total_amount: moneyAmount,
  paid_amount: z
    .number({ invalid_type_error: "ยอดที่จ่ายไปแล้วต้องเป็นตัวเลข" })
    .finite()
    .min(0, "ยอดที่จ่ายไปแล้วต้องไม่ติดลบ")
    .max(9999999999.99)
    .default(0),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .or(z.literal("")),
  interest_rate: z.number().finite().min(0).max(100).nullable().optional(),
  note: z.string().max(300, "หมายเหตุยาวเกิน 300 ตัวอักษร").default(""),
});

export const debtPaymentSchema = z.object({
  debt_id: z.string().min(1, "กรุณาเลือกรายการหนี้สิน"),
  account_id: z.string().nullable().optional(),
  amount: moneyAmount,
  payment_date: dateString,
  note: z.string().max(300, "หมายเหตุยาวเกิน 300 ตัวอักษร").default(""),
});

export const monthlyBillSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "รูปแบบเดือนไม่ถูกต้อง (YYYY-MM)"),
  title: z
    .string()
    .trim()
    .min(1, "กรุณากรอกชื่อรายการที่ต้องจ่าย")
    .max(120, "ชื่อรายการยาวเกิน 120 ตัวอักษร"),
  amount: moneyAmount,
  due_day: z.number().int().min(1).max(31).nullable().optional(),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .or(z.literal("")),
  category_id: z.string().nullable().optional(),
  person_name: z.string().trim().max(100, "ชื่อผู้รับเงินยาวเกิน 100 ตัวอักษร").default(""),
  is_recurring: z.boolean().default(true),
  save_preset: z.boolean().optional().default(true),
  note: z.string().max(300, "หมายเหตุยาวเกิน 300 ตัวอักษร").default(""),
});

export const payMonthlyBillSchema = z.object({
  action: z.enum(["pay", "unpay", "toggle"]),
  paid_date: dateString.optional(),
});

export const copyRecurringBillsSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, "รูปแบบเดือนไม่ถูกต้อง (YYYY-MM)"),
});

export const billPresetSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "กรุณากรอกชื่อรายการที่ต้องจ่าย")
    .max(120, "ชื่อรายการยาวเกิน 120 ตัวอักษร"),
  default_amount: z
    .number({ invalid_type_error: "จำนวนเงินต้องเป็นตัวเลข" })
    .finite()
    .positive("จำนวนเงินต้องมากกว่า 0")
    .max(9999999999.99)
    .nullable()
    .optional(),
  due_day: z.number().int().min(1).max(31).nullable().optional(),
  person_name: z.string().trim().max(100, "ชื่อผู้รับเงินยาวเกิน 100 ตัวอักษร").default(""),
  note: z.string().max(300, "หมายเหตุยาวเกิน 300 ตัวอักษร").default(""),
});
