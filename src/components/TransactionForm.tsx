"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BookmarkPlus,
  CalendarClock,
  Camera,
  Check,
  ListChecks,
  Loader2,
  Trash2,
  User,
  Wallet,
  X,
} from "lucide-react";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { apiRequest, useFinance } from "@/components/FinanceProvider";
import { IconGlyph } from "@/components/IconGlyph";
import { getMonthBillsWithSync, normalizeBillTitle } from "@/lib/bill-sync";
import { computeDebtExpenseSync, isDebtCategory } from "@/lib/debt-sync";
import { formatTHB, formatThaiMonth, getTodayISO, roundMoney } from "@/lib/format";
import type {
  Debt,
  MonthlyBill,
  TitlePreset,
  Transaction,
  TransactionType,
} from "@/types/finance";

async function compressImageToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("กรุณาเลือกไฟล์รูปภาพเท่านั้น (JPG, PNG, WebP)");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("ไฟล์รูปภาพต้องมีขนาดไม่เกิน 10 MB");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("ไฟล์รูปภาพไม่ถูกต้อง"));
      img.onload = () => {
        const maxDim = 1200;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function TransactionForm({
  initialTx,
  defaultType = "expense",
  initialBillId = null,
  onSuccess,
  onCancel,
}: {
  initialTx?: Transaction | null;
  defaultType?: TransactionType;
  initialBillId?: string | null;
  onSuccess?: () => void;
  onCancel?: () => void;
}) {
  const {
    accounts,
    categories,
    transactions,
    titlePresets,
    debts,
    monthlyBills,
    categoryMap,
    refresh,
    notify,
  } = useFinance();

  const [type, setType] = useState<TransactionType>(initialTx?.type ?? defaultType);
  const [amount, setAmount] = useState<string>(initialTx ? String(initialTx.amount) : "");
  const [title, setTitle] = useState<string>(initialTx?.title ?? "");
  const [transactionDate, setTransactionDate] = useState<string>(
    initialTx?.transaction_date ?? getTodayISO()
  );
  const [accountId, setAccountId] = useState<string>(
    initialTx?.account_id ?? accounts[0]?.id ?? ""
  );
  const [toAccountId, setToAccountId] = useState<string>(
    initialTx?.to_account_id ?? accounts[1]?.id ?? ""
  );
  const [categoryId, setCategoryId] = useState<string>(initialTx?.category_id ?? "");
  const [personName, setPersonName] = useState<string>(initialTx?.person_name ?? "");
  const [note, setNote] = useState<string>(initialTx?.note ?? "");
  const [receiptUrl, setReceiptUrl] = useState<string | null>(initialTx?.receipt_url ?? null);
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState(false);

  // Preset management UI state
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [newPresetTitle, setNewPresetTitle] = useState("");
  const [newPresetAmount, setNewPresetAmount] = useState("");
  const [newPresetPerson, setNewPresetPerson] = useState("");
  const [newPresetCategoryId, setNewPresetCategoryId] = useState("");
  const [deletePresetTarget, setDeletePresetTarget] = useState<TitlePreset | null>(null);
  const [deletingPreset, setDeletingPreset] = useState(false);

  // Stable idempotency key per draft to prevent accidental double submissions
  const idempotencyKeyRef = useRef<string>(makeUuid());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const appliedInitialBillRef = useRef<string | null>(null);

  const typePresets = useMemo(
    () => titlePresets.filter((p) => p.type === type),
    [titlePresets, type]
  );

  const activeMonth = (transactionDate || getTodayISO()).slice(0, 7);

  const unpaidBillsForMonth = useMemo(() => {
    if (type !== "expense" || initialTx || monthlyBills.length === 0) return [];
    return getMonthBillsWithSync(monthlyBills, transactions, activeMonth)
      .filter((item) => !item.effectivePaid)
      .map((item) => item.bill);
  }, [type, initialTx, monthlyBills, transactions, activeMonth]);

  const activeDebts = useMemo(() => {
    if (type !== "expense" || debts.length === 0) return [];
    const sync = computeDebtExpenseSync(debts, transactions, categoryMap);
    return debts.filter((d) => {
      const effPaid = roundMoney(d.paid_amount + (sync.byDebtId.get(d.id)?.txPaid ?? 0));
      return effPaid < d.total_amount - 0.009;
    });
  }, [type, debts, transactions, categoryMap]);

  const allPeople = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const tx of transactions) {
      const p = tx.person_name?.trim();
      if (p && !seen.has(p)) {
        seen.add(p);
        list.push(p);
      }
    }
    for (const pre of titlePresets) {
      const p = pre.person_name?.trim();
      if (p && !seen.has(p)) {
        seen.add(p);
        list.push(p);
      }
    }
    for (const d of debts) {
      const p = d.creditor?.trim();
      if (p && !seen.has(p)) {
        seen.add(p);
        list.push(p);
      }
    }
    for (const b of monthlyBills) {
      const p = b.person_name?.trim();
      if (p && !seen.has(p)) {
        seen.add(p);
        list.push(p);
      }
    }
    return list;
  }, [transactions, titlePresets, debts, monthlyBills]);

  const recentPeople = useMemo(() => allPeople.slice(0, 8), [allPeople]);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === (type === "income" ? "income" : "expense")),
    [categories, type]
  );

  const selectedCategoryId = useMemo(() => {
    if (type === "transfer") return "";
    if (categoryId && filteredCategories.some((c) => c.id === categoryId)) return categoryId;
    return filteredCategories[0]?.id ?? "";
  }, [type, categoryId, filteredCategories]);

  const effectiveAccountId = accountId || accounts[0]?.id || "";
  const effectiveToAccountId =
    toAccountId && toAccountId !== effectiveAccountId
      ? toAccountId
      : accounts.find((a) => a.id !== effectiveAccountId)?.id || "";

  const applyPreset = (preset: TitlePreset) => {
    setTitle(preset.title);
    setSelectedBillId(null);
    setDuplicateWarning(false);
    if (preset.default_amount && preset.default_amount > 0) {
      setAmount(String(preset.default_amount));
    }
    if (preset.category_id && type !== "transfer") {
      if (filteredCategories.some((c) => c.id === preset.category_id)) {
        setCategoryId(preset.category_id);
      }
    }
    if (preset.person_name) {
      setPersonName(preset.person_name);
    }
    notify(`เลือก “${preset.title}” แล้ว`, "info");
  };

  const applyDebtQuickFill = (debt: Debt) => {
    setTitle(debt.name);
    setSelectedBillId(null);
    setDuplicateWarning(false);
    const debtCat = categories.find((c) => c.type === "expense" && isDebtCategory(c));
    if (debtCat) setCategoryId(debtCat.id);
    if (debt.creditor) setPersonName(debt.creditor);
    notify(
      `เลือกจ่ายหนี้ “${debt.name}” (หมวดหนี้สิน) แล้ว — จะซิงก์ยอดเข้าหน้าหนี้สินอัตโนมัติ`,
      "info"
    );
  };

  const applyBillQuickFill = useCallback(
    (bill: MonthlyBill, silent = false) => {
      const expenseCats = categories.filter((c) => c.type === "expense");
      const normTitle = normalizeBillTitle(bill.title);

      setType("expense");
      setTitle(bill.title);
      setAmount(String(bill.amount));
      setPersonName(bill.person_name || "");
      setNote(bill.note || "");
      setSelectedBillId(bill.id);
      setDuplicateWarning(false);

      // Keep transaction date in the bill's month so auto-sync marks the bill paid automatically
      if (bill.month && transactionDate.slice(0, 7) !== bill.month) {
        const today = getTodayISO();
        setTransactionDate(today.slice(0, 7) === bill.month ? today : `${bill.month}-01`);
      }

      // Smart category guess from bill, previous matching expense, preset, or debt
      let guessedCatId: string | null = null;
      if (bill.category_id && expenseCats.some((c) => c.id === bill.category_id)) {
        guessedCatId = bill.category_id;
      }
      if (!guessedCatId) {
        const prevTx = transactions.find(
          (tx) =>
            tx.type === "expense" &&
            tx.category_id &&
            normalizeBillTitle(tx.title) === normTitle &&
            expenseCats.some((c) => c.id === tx.category_id)
        );
        if (prevTx?.category_id) guessedCatId = prevTx.category_id;
      }
      if (!guessedCatId) {
        const matchingPreset = titlePresets.find(
          (p) =>
            p.type === "expense" &&
            p.category_id &&
            normalizeBillTitle(p.title) === normTitle &&
            expenseCats.some((c) => c.id === p.category_id)
        );
        if (matchingPreset?.category_id) guessedCatId = matchingPreset.category_id;
      }
      if (!guessedCatId && debts.some((d) => normalizeBillTitle(d.name) === normTitle)) {
        const debtCat = expenseCats.find((c) => isDebtCategory(c));
        if (debtCat) guessedCatId = debtCat.id;
      }
      if (guessedCatId) setCategoryId(guessedCatId);

      if (!silent) {
        notify(
          `ดึง “${bill.title}” (${formatTHB(bill.amount)}) แล้ว — กดบันทึกเพื่อตัดรายจ่ายและอัปเดตสถานะจ่ายแล้วอัตโนมัติ`,
          "info"
        );
      }
    },
    [categories, transactions, titlePresets, debts, transactionDate, notify]
  );

  useEffect(() => {
    if (!initialBillId || initialTx) return;
    if (appliedInitialBillRef.current === initialBillId) return;
    const found = monthlyBills.find((b) => b.id === initialBillId);
    if (!found) return;
    appliedInitialBillRef.current = initialBillId;
    applyBillQuickFill(found, false);
  }, [initialBillId, initialTx, monthlyBills, applyBillQuickFill]);

  const handleQuickSavePreset = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      notify("กรุณาพิมพ์ชื่อรายการก่อนกดบันทึก", "error");
      return;
    }
    setSavingPreset(true);
    try {
      const numAmt = Number(amount);
      await apiRequest("/api/presets", {
        method: "POST",
        body: JSON.stringify({
          type,
          title: cleanTitle,
          default_amount: Number.isFinite(numAmt) && numAmt > 0 ? numAmt : null,
          category_id: type === "transfer" ? null : selectedCategoryId || null,
          person_name: personName.trim(),
        }),
      });
      await refresh(true);
      notify(`บันทึก “${cleanTitle}” ไว้ใช้ล่วงหน้าแล้ว`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "บันทึกรายการล่วงหน้าไม่สำเร็จ", "error");
    } finally {
      setSavingPreset(false);
    }
  };

  const handleAddPresetFromModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newPresetTitle.trim();
    if (!cleanTitle) return;
    setSavingPreset(true);
    try {
      const numAmt = Number(newPresetAmount);
      await apiRequest("/api/presets", {
        method: "POST",
        body: JSON.stringify({
          type,
          title: cleanTitle,
          default_amount: Number.isFinite(numAmt) && numAmt > 0 ? numAmt : null,
          category_id: type === "transfer" ? null : newPresetCategoryId || null,
          person_name: newPresetPerson.trim(),
        }),
      });
      setNewPresetTitle("");
      setNewPresetAmount("");
      setNewPresetPerson("");
      setNewPresetCategoryId("");
      await refresh(true);
      notify(`เพิ่ม “${cleanTitle}” ไว้ใช้ล่วงหน้าแล้ว`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "เพิ่มรายการล่วงหน้าไม่สำเร็จ", "error");
    } finally {
      setSavingPreset(false);
    }
  };

  const handleConfirmDeletePreset = async () => {
    if (!deletePresetTarget) return;
    setDeletingPreset(true);
    try {
      await apiRequest(`/api/presets/${deletePresetTarget.id}`, { method: "DELETE" });
      await refresh(true);
      notify(`ลบชื่อรายการล่วงหน้า “${deletePresetTarget.title}” แล้ว`);
      setDeletePresetTarget(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : "ลบรายการล่วงหน้าไม่สำเร็จ", "error");
    } finally {
      setDeletingPreset(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setReceiptUrl(dataUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "อัปโหลดรูปภาพไม่สำเร็จ");
    }
  };

  const addQuickAmount = (delta: number) => {
    const current = Number(amount) || 0;
    setAmount(String(current + delta));
    setDuplicateWarning(false);
  };

  const handleSubmit = async (e: React.FormEvent, forceDuplicate = false) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError("กรุณาระบุจำนวนเงินมากกว่า 0 บาท");
      return;
    }
    if (!title.trim()) {
      setFormError("กรุณากรอกชื่อรายการ");
      return;
    }
    if (!effectiveAccountId) {
      setFormError("กรุณาสร้างบัญชีอย่างน้อย 1 บัญชีก่อนบันทึกรายการ");
      return;
    }
    if (type === "transfer") {
      if (!effectiveToAccountId || effectiveToAccountId === effectiveAccountId) {
        setFormError("การโอนเงินต้องมีบัญชีต้นทางและบัญชีปลายทางที่ต่างกัน (อย่างน้อย 2 บัญชี)");
        return;
      }
    } else if (!selectedCategoryId) {
      setFormError("กรุณาเลือกหมวดหมู่");
      return;
    }

    // Soft duplicate check (same type, title, amount, date, account on new entry)
    if (!initialTx && !forceDuplicate) {
      const possibleDup = transactions.find(
        (t) =>
          t.type === type &&
          t.title.trim().toLowerCase() === title.trim().toLowerCase() &&
          Math.abs(t.amount - numericAmount) < 0.01 &&
          t.transaction_date === transactionDate &&
          t.account_id === effectiveAccountId
      );
      if (possibleDup) {
        setDuplicateWarning(true);
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        type,
        title: title.trim(),
        amount: numericAmount,
        transaction_date: transactionDate,
        category_id: type === "transfer" ? null : selectedCategoryId,
        account_id: effectiveAccountId,
        to_account_id: type === "transfer" ? effectiveToAccountId : null,
        person_name: personName.trim(),
        note: note.trim(),
        receipt_url: receiptUrl,
        idempotency_key: initialTx ? undefined : idempotencyKeyRef.current,
      };

      if (initialTx) {
        await apiRequest(`/api/transactions/${initialTx.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        notify("แก้ไขรายการธุรกรรมเรียบร้อยแล้ว");
      } else {
        await apiRequest("/api/transactions", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        const wasFromBill = Boolean(selectedBillId);
        idempotencyKeyRef.current = makeUuid();
        setAmount("");
        setTitle("");
        setPersonName("");
        setNote("");
        setReceiptUrl(null);
        setSelectedBillId(null);
        setDuplicateWarning(false);
        notify(
          type === "income"
            ? "บันทึกรายรับเรียบร้อยแล้ว"
            : type === "expense"
            ? wasFromBill
              ? "บันทึกรายจ่ายและอัปเดตสถานะ “จ่ายแล้ว” อัตโนมัติเรียบร้อย!"
              : "บันทึกรายจ่ายเรียบร้อยแล้ว"
            : "บันทึกการโอนเงินเรียบร้อยแล้ว"
        );
      }

      await refresh(true);
      onSuccess?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "บันทึกรายการไม่สำเร็จ");
    } finally {
      setSubmitting(false);
    }
  };

  if (accounts.length === 0) {
    return (
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-8 text-center">
        <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
          <Wallet className="w-7 h-7" />
        </div>
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
          ยังไม่มีบัญชีสำหรับบันทึกรายการ
        </h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-5 max-w-sm mx-auto">
          สร้างบัญชีเงินสด บัญชีธนาคาร หรือ E-Wallet ก่อนเริ่มบันทึกรายรับ-รายจ่าย เพื่อคำนวณยอดเงินคงเหลืออัตโนมัติ
        </p>
        <Link
          href="/accounts"
          className="inline-flex items-center justify-center px-5 py-3 rounded-2xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
        >
          ไปสร้างบัญชีแรกของคุณ
        </Link>
      </div>
    );
  }

  const typeLabel = type === "income" ? "รายรับ" : type === "transfer" ? "โอนเงิน" : "รายจ่าย";

  return (
    <>
    <form onSubmit={(e) => handleSubmit(e, false)} className="space-y-5">
      {/* Segmented Transaction Type Switcher */}
      <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/90">
        {(
          [
            { key: "expense", label: "รายจ่าย", icon: ArrowUpRight, active: "bg-rose-600 text-white shadow-sm" },
            { key: "income", label: "รายรับ", icon: ArrowDownLeft, active: "bg-emerald-600 text-white shadow-sm" },
            { key: "transfer", label: "โอนเงิน", icon: ArrowLeftRight, active: "bg-blue-600 text-white shadow-sm" },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isSelected = type === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setType(tab.key);
                setDuplicateWarning(false);
                setFormError(null);
              }}
              className={`flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl text-sm font-semibold transition-all ${
                isSelected
                  ? tab.active
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Pull from Unpaid Monthly Bills (Quick 1-Tap Expense Fill) */}
      {type === "expense" && !initialTx && unpaidBillsForMonth.length > 0 && (
        <div className="rounded-3xl bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-indigo-950 dark:text-indigo-100">
                  ดึงจากรายการที่ต้องจ่าย ({formatThaiMonth(activeMonth, "short")})
                </p>
                <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                  แตะเลือกรายการเพื่อเติมข้อมูลอัตโนมัติ เมื่อบันทึกแล้วจะติ๊ก “จ่ายแล้ว” ให้ทันที
                </p>
              </div>
            </div>
            {unpaidBillsForMonth.length > 3 && (
              <select
                aria-label="เลือกรายการที่ต้องจ่าย"
                value=""
                onChange={(e) => {
                  const found = unpaidBillsForMonth.find((b) => b.id === e.target.value);
                  if (found) applyBillQuickFill(found);
                }}
                className="min-h-[36px] max-w-[175px] px-2.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs font-semibold text-indigo-700 dark:text-indigo-300"
              >
                <option value="">เลือกทั้งหมด ({unpaidBillsForMonth.length})</option>
                {unpaidBillsForMonth.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} ({formatTHB(b.amount)})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="max-h-[132px] overflow-y-auto custom-scrollbar pr-1.5 flex flex-wrap gap-2">
            {unpaidBillsForMonth.map((b) => {
              const isPicked = selectedBillId === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => applyBillQuickFill(b)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-semibold transition-all ${
                    isPicked
                      ? "bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-300 dark:ring-indigo-500/40"
                      : "bg-white dark:bg-slate-900 text-indigo-900 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100/70 dark:hover:bg-indigo-900/40"
                  }`}
                >
                  <span>{b.title}</span>
                  <span
                    className={`tabular-nums ${
                      isPicked ? "text-indigo-100" : "text-indigo-600 dark:text-indigo-400"
                    }`}
                  >
                    {formatTHB(b.amount)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Large Mobile-Friendly THB Amount Input */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5">
        <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
          จำนวนเงิน (บาท)
        </label>
        <div className="flex items-center gap-2">
          <span
            className={`text-3xl font-bold ${
              type === "income"
                ? "text-emerald-600 dark:text-emerald-400"
                : type === "expense"
                ? "text-rose-600 dark:text-rose-400"
                : "text-blue-600 dark:text-blue-400"
            }`}
          >
            ฿
          </span>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            placeholder="0.00"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setDuplicateWarning(false);
            }}
            className="w-full text-3xl sm:text-4xl font-bold tabular-nums bg-transparent outline-none text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-700"
            required
          />
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          {[50, 100, 500, 1000, 5000].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => addQuickAmount(v)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums transition-colors"
            >
              +{v.toLocaleString()}
            </button>
          ))}
        </div>
      </div>

      {/* Transfer Info Banner */}
      {type === "transfer" && (
        <div className="rounded-2xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200/70 dark:border-blue-500/20 px-4 py-3 text-xs text-blue-700 dark:text-blue-300">
          การโอนเงินระหว่างบัญชีจะปรับยอดทั้งสองบัญชีอัตโนมัติ และ<strong>ไม่ถูกนับรวม</strong>เป็นรายรับหรือรายจ่ายในรายงาน
        </div>
      )}

      {/* Details Card */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                ชื่อรายการ *
              </label>
              <button
                type="button"
                onClick={() => setPresetModalOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>จัดการรายการล่วงหน้า ({typePresets.length})</span>
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                list="title-preset-suggestions"
                placeholder={
                  type === "income"
                    ? "พิมพ์เอง หรือเลือกจากรายการล่วงหน้า เช่น เงินเดือน"
                    : type === "transfer"
                    ? "พิมพ์เอง หรือเลือกจากรายการล่วงหน้า เช่น โอนเข้าบัญชีออมทรัพย์"
                    : "พิมพ์เอง หรือเลือกจากรายการล่วงหน้า เช่น ข้าวกลางวัน, ค่ารถไฟฟ้า"
                }
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setDuplicateWarning(false);
                }}
                maxLength={140}
                className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
              <button
                type="button"
                disabled={savingPreset}
                onClick={handleQuickSavePreset}
                title="บันทึกชื่อรายการนี้ไว้ใช้ซ้ำภายหลัง"
                className="shrink-0 inline-flex items-center gap-1 px-3 min-h-[44px] rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 text-xs font-semibold disabled:opacity-50 transition-colors"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>บันทึก</span>
              </button>
            </div>
            <datalist id="title-preset-suggestions">
              {typePresets.map((p) => (
                <option key={p.id} value={p.title} />
              ))}
              {activeDebts.map((d) => (
                <option key={`debt-${d.id}`} value={d.name} />
              ))}
            </datalist>

            {typePresets.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {typePresets.slice(0, 10).map((p) => {
                  const isActive = title.trim().toLowerCase() === p.title.toLowerCase();
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p)}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                        isActive
                          ? "bg-blue-600 text-white"
                          : "bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300"
                      }`}
                    >
                      {p.title}
                      {p.default_amount ? ` · ฿${p.default_amount.toLocaleString()}` : ""}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1.5">
                พิมพ์ชื่อรายการแล้วกด “บันทึก” หรือกด “จัดการรายการล่วงหน้า” เพื่อเพิ่มรายการที่ใช้บ่อยไว้ดึงมาใช้ได้ใน 1 แตะ
              </p>
            )}

            {activeDebts.length > 0 && (
              <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 mb-1.5">
                  จ่ายหนี้สิน (เลือกเพื่อตัดยอดในหน้าหนี้สินอัตโนมัติ):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeDebts.map((d) => {
                    const isSelected = title.trim().toLowerCase() === d.name.toLowerCase();
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => applyDebtQuickFill(d)}
                        className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                          isSelected
                            ? "bg-rose-600 text-white"
                            : "bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {d.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              วันที่ทำรายการ *
            </label>
            <input
              type="date"
              value={transactionDate}
              onChange={(e) => {
                setTransactionDate(e.target.value);
                setDuplicateWarning(false);
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
        </div>

        {/* Person Involved (Optional with existing people picker & quick-tap chips) */}
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
            ผู้ที่เกี่ยวข้อง / บุคคลในรายการ (ไม่บังคับ)
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                list="recent-people-suggestions"
                placeholder={
                  type === "income"
                    ? "พิมพ์เอง หรือเลือกจากที่มีอยู่แล้ว เช่น บริษัท ABC"
                    : type === "transfer"
                    ? "พิมพ์เอง หรือเลือกจากที่มีอยู่แล้ว เช่น แม่, แฟน"
                    : "พิมพ์เอง หรือเลือกจากที่มีอยู่แล้ว เช่น แม่, เพื่อนสมชาย"
                }
                value={personName}
                onChange={(e) => setPersonName(e.target.value)}
                maxLength={100}
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <datalist id="recent-people-suggestions">
                {allPeople.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
            {allPeople.length > 0 && (
              <select
                aria-label="เลือกผู้ที่เกี่ยวข้องที่มีอยู่แล้ว"
                value=""
                onChange={(e) => {
                  if (e.target.value) setPersonName(e.target.value);
                }}
                className="max-w-[144px] min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold shrink-0"
              >
                <option value="">เลือกเดิม ({allPeople.length})</option>
                {allPeople.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            )}
          </div>
          {recentPeople.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {recentPeople.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPersonName(p)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                    personName === p
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Account Selection */}
        <div className={`grid grid-cols-1 ${type === "transfer" ? "sm:grid-cols-2" : ""} gap-4`}>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {type === "transfer" ? "จากบัญชี (ต้นทาง) *" : "บัญชีที่เกี่ยวข้อง *"}
            </label>
            <select
              value={effectiveAccountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({formatTHB(acc.balance)})
                </option>
              ))}
            </select>
          </div>

          {type === "transfer" && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                ไปยังบัญชี (ปลายทาง) *
              </label>
              {accounts.length < 2 ? (
                <p className="text-xs text-rose-600 dark:text-rose-400 py-2.5">
                  ต้องมีอย่างน้อย 2 บัญชีจึงจะโอนเงินได้ —{" "}
                  <Link href="/accounts" className="underline font-semibold">
                    เพิ่มบัญชี
                  </Link>
                </p>
              ) : (
                <select
                  value={effectiveToAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                >
                  {accounts
                    .filter((acc) => acc.id !== effectiveAccountId)
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({formatTHB(acc.balance)})
                      </option>
                    ))}
                </select>
              )}
            </div>
          )}
        </div>

        {/* Category Grid (Income / Expense only) */}
        {type !== "transfer" && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                หมวดหมู่ *
              </label>
              <Link
                href="/categories"
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-medium"
              >
                จัดการหมวดหมู่
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {filteredCategories.map((cat) => {
                const selected = selectedCategoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryId(cat.id)}
                    className={`flex items-center gap-2 p-2.5 min-h-[44px] rounded-xl border text-left transition-all ${
                      selected
                        ? "border-blue-600 bg-blue-50/80 dark:bg-blue-500/15 dark:border-blue-400 ring-1 ring-blue-500"
                        : "border-slate-200/80 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: cat.color }}
                    >
                      <IconGlyph name={cat.icon} className="w-4 h-4" />
                    </span>
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                      {cat.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Note */}
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
            หมายเหตุ (ไม่บังคับ)
          </label>
          <textarea
            rows={2}
            placeholder="รายละเอียดเพิ่มเติม..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
          />
        </div>

        {/* Receipt Image Upload */}
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
            รูปภาพใบเสร็จ (ถ้ามี)
          </label>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          {receiptUrl ? (
            <div className="relative inline-block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={receiptUrl}
                alt="ตัวอย่างใบเสร็จ"
                className="h-32 w-auto rounded-2xl border border-slate-200 dark:border-slate-700 object-cover"
              />
              <button
                type="button"
                onClick={() => setReceiptUrl(null)}
                className="absolute -top-2 -right-2 p-1.5 rounded-full bg-rose-600 text-white shadow-md hover:bg-rose-700"
                aria-label="ลบรูปใบเสร็จ"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-2 w-full sm:w-auto px-4 min-h-[44px] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 transition-colors"
            >
              <Camera className="w-4 h-4" />
              <span>แนบรูปภาพใบเสร็จ</span>
            </button>
          )}
        </div>
      </div>

      {/* Duplicate Warning */}
      {duplicateWarning && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 p-4 space-y-3">
          <div className="flex items-start gap-2.5 text-amber-800 dark:text-amber-200 text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">พบรายการที่คล้ายกันในวันเดียวกัน</p>
              <p className="text-xs opacity-90 mt-0.5">
                มีรายการ “{title}” จำนวน {formatTHB(Number(amount) || 0)} ในบัญชีนี้แล้ว ต้องการบันทึกซ้ำหรือไม่?
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={(e) => handleSubmit(e, true)}
              className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
            >
              ยืนยันบันทึกเพิ่ม
            </button>
            <button
              type="button"
              onClick={() => setDuplicateWarning(false)}
              className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              ยกเลิก
            </button>
          </div>
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
        >
          {formError}
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-col-reverse sm:flex-row gap-3">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="sm:w-36 min-h-[48px] rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            ยกเลิก
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="flex-1 min-h-[48px] rounded-2xl bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 disabled:opacity-60 text-white text-sm font-semibold shadow-md shadow-blue-600/20 flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>กำลังบันทึก...</span>
            </>
          ) : (
            <>
              <Check className="w-4 h-4" />
              <span>{initialTx ? "บันทึกการแก้ไข" : "บันทึกรายการ"}</span>
            </>
          )}
        </button>
      </div>
    </form>

    {/* Manage Pre-saved Transaction Titles Modal */}
    {presetModalOpen && (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={() => setPresetModalOpen(false)}
      >
        <div
          className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90dvh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              จัดการชื่อรายการล่วงหน้า ({typeLabel})
            </h3>
            <button
              type="button"
              onClick={() => setPresetModalOpen(false)}
              className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form
            onSubmit={handleAddPresetFromModal}
            className="space-y-2.5 pb-4 mb-4 border-b border-slate-100 dark:border-slate-800"
          >
            <input
              type="text"
              required
              maxLength={140}
              value={newPresetTitle}
              onChange={(e) => setNewPresetTitle(e.target.value)}
              placeholder="ชื่อรายการที่ใช้บ่อย เช่น กาแฟ, ค่าทางด่วน, เงินเดือน"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={newPresetAmount}
                onChange={(e) => setNewPresetAmount(e.target.value)}
                placeholder="จำนวนเงินประจำ (ไม่บังคับ)"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums text-slate-900 dark:text-white"
              />
              <input
                type="text"
                list="modal-people-suggestions"
                maxLength={100}
                value={newPresetPerson}
                onChange={(e) => setNewPresetPerson(e.target.value)}
                placeholder="ผู้ที่เกี่ยวข้อง (ไม่บังคับ)"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <datalist id="modal-people-suggestions">
              {allPeople.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            {allPeople.length > 0 && (
              <div className="space-y-1.5">
                <select
                  aria-label="ดึงผู้ที่เกี่ยวข้องที่มีอยู่แล้ว"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) setNewPresetPerson(e.target.value);
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium"
                >
                  <option value="">
                    เลือกผู้ที่เกี่ยวข้องที่มีอยู่แล้ว ({allPeople.length} รายชื่อ)
                  </option>
                  {allPeople.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-1.5">
                  {recentPeople.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setNewPresetPerson(p)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                        newPresetPerson === p
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 hover:bg-emerald-100 dark:bg-slate-800 dark:hover:bg-emerald-500/20 text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {type !== "transfer" && (
              <select
                value={newPresetCategoryId}
                onChange={(e) => setNewPresetCategoryId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
              >
                <option value="">ไม่ระบุหมวดหมู่ล่วงหน้า</option>
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    หมวด: {c.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="submit"
              disabled={savingPreset}
              className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold"
            >
              {savingPreset ? "กำลังบันทึก..." : "+ เพิ่มรายการล่วงหน้า"}
            </button>
          </form>

          <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar pr-2">
            {typePresets.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                ยังไม่มีชื่อรายการที่บันทึกไว้สำหรับ{typeLabel}
              </p>
            ) : (
              typePresets.map((p) => {
                const cat = p.category_id ? categoryMap.get(p.category_id) : null;
                const meta = [
                  p.default_amount ? formatTHB(p.default_amount) : "",
                  cat ? cat.name : "",
                  p.person_name || "",
                ]
                  .filter(Boolean)
                  .join(" • ");
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {p.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {meta || "ชื่อรายการอย่างเดียว"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          applyPreset(p);
                          setPresetModalOpen(false);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                      >
                        ใช้
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletePresetTarget(p)}
                        className="px-2 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-xs font-semibold"
                      >
                        ลบ
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    )}

    <ConfirmDeleteModal
      open={Boolean(deletePresetTarget)}
      title="ยืนยันการลบรายการล่วงหน้า?"
      description={
        deletePresetTarget
          ? `ต้องการลบชื่อรายการล่วงหน้า “${deletePresetTarget.title}” ใช่หรือไม่?`
          : ""
      }
      warning="รายการธุรกรรมเดิมที่คุณบันทึกไปแล้วจะยังคงอยู่ตามปกติ"
      confirmLabel="ลบรายการล่วงหน้า"
      loading={deletingPreset}
      onConfirm={handleConfirmDeletePreset}
      onCancel={() => setDeletePresetTarget(null)}
    />
    </>
  );
}
