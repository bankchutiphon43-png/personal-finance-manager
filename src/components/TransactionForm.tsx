"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Camera,
  Check,
  Loader2,
  Trash2,
  User,
  Wallet,
} from "lucide-react";
import { apiRequest, useFinance } from "@/components/FinanceProvider";
import { IconGlyph } from "@/components/IconGlyph";
import { formatTHB, getTodayISO } from "@/lib/format";
import type { Transaction, TransactionType } from "@/types/finance";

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
  onSuccess,
  onCancel,
}: {
  initialTx?: Transaction | null;
  defaultType?: TransactionType;
  onSuccess?: () => void;
  onCancel?: () => void;
}) {
  const { accounts, categories, transactions, refresh, notify } = useFinance();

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
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState(false);

  // Stable idempotency key per draft to prevent accidental double submissions
  const idempotencyKeyRef = useRef<string>(makeUuid());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const recentPeople = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const tx of transactions) {
      const p = tx.person_name?.trim();
      if (p && !seen.has(p)) {
        seen.add(p);
        list.push(p);
        if (list.length >= 8) break;
      }
    }
    return list;
  }, [transactions]);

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
        idempotencyKeyRef.current = makeUuid();
        setAmount("");
        setTitle("");
        setPersonName("");
        setNote("");
        setReceiptUrl(null);
        setDuplicateWarning(false);
        notify(
          type === "income"
            ? "บันทึกรายรับเรียบร้อยแล้ว"
            : type === "expense"
            ? "บันทึกรายจ่ายเรียบร้อยแล้ว"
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

  return (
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
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              ชื่อรายการ *
            </label>
            <input
              type="text"
              placeholder={
                type === "income"
                  ? "เช่น เงินเดือนประจำเดือน"
                  : type === "transfer"
                  ? "เช่น โอนเข้าบัญชีออมทรัพย์"
                  : "เช่น ข้าวกลางวัน, ค่ารถไฟฟ้า"
              }
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDuplicateWarning(false);
              }}
              maxLength={140}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>

          <div>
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

        {/* Person Involved (Optional with quick-tap recent people) */}
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
            ผู้ที่เกี่ยวข้อง / บุคคลในรายการ (ไม่บังคับ)
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              list="recent-people-suggestions"
              placeholder={
                type === "income"
                  ? "เช่น บริษัท ABC, ลูกค้าคุณเมย์, คุณพ่อ"
                  : type === "transfer"
                  ? "เช่น แม่, แฟน, บัญชีตัวเอง"
                  : "เช่น แม่, แฟน, เพื่อนสมชาย, ร้านเจ๊แดง"
              }
              value={personName}
              onChange={(e) => setPersonName(e.target.value)}
              maxLength={100}
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <datalist id="recent-people-suggestions">
              {recentPeople.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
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
  );
}
