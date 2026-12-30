"use client";

import React, { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { TransactionForm } from "@/components/TransactionForm";
import type { TransactionType } from "@/types/finance";

function AddTransactionInner() {
  const router = useRouter();
  const params = useSearchParams();
  const rawType = params.get("type");
  const billId = params.get("billId");
  const defaultType: TransactionType =
    billId ? "expense" : rawType === "income" || rawType === "transfer" ? rawType : "expense";

  return (
    <div className="max-w-2xl mx-auto">
      <TransactionForm
        defaultType={defaultType}
        initialBillId={billId}
        onSuccess={() => router.push("/transactions")}
      />
    </div>
  );
}

export default function AddTransactionPage() {
  return (
    <AppShell
      title="เพิ่มรายรับ / รายจ่าย"
      subtitle="บันทึกรายการใหม่พร้อมคำนวณยอดเงินในบัญชีอัตโนมัติ"
    >
      <Suspense fallback={<div className="h-96 rounded-3xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />}>
        <AddTransactionInner />
      </Suspense>
    </AppShell>
  );
}
