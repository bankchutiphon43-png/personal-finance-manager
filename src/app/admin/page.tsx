"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export default function AdminPage() {
  return (
    <div className="min-h-dvh flex items-center justify-center px-4 py-8 bg-slate-50 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center space-y-4 shadow-lg">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
          <ShieldCheck className="w-7 h-7" />
        </div>
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">
          ระบบยืนยันตัวตนด้วยบัญชี Google
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          MoneyFlow ใช้ระบบเข้าสู่ระบบผ่านบัญชี Google (Firebase Authentication) เพื่อความปลอดภัยสูงสุดและซิงก์ข้อมูลข้ามทุกอุปกรณ์แบบเรียลไทม์ การเปลี่ยนรหัสผ่านและการกู้คืนบัญชีจัดการโดยตรงผ่านบัญชี Google ของคุณ
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center gap-2 w-full min-h-[44px] rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>กลับไปหน้าหลัก</span>
        </Link>
      </div>
    </div>
  );
}
