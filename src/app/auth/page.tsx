"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cloud, ExternalLink, Loader2, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import { useFinance } from "@/components/FinanceProvider";

export default function AuthPage() {
  const router = useRouter();
  const {
    user,
    signingIn,
    signInGoogle,
    signInNeedsBrowser,
    standaloneSignInUrl,
  } = useFinance();

  useEffect(() => {
    if (user) {
      router.replace("/");
    }
  }, [user, router]);

  const handleGoogleLogin = async () => {
    const ok = await signInGoogle();
    if (ok) {
      router.replace("/");
    }
  };

  return (
    <div className="min-h-dvh flex flex-col justify-center items-center px-4 py-8 bg-gradient-to-br from-slate-50 via-blue-50/50 to-emerald-50/50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <div className="w-full max-w-md">
        <div className="text-center mb-7">
          <div className="w-16 h-16 mx-auto mb-4 rounded-3xl bg-gradient-to-br from-blue-600 to-emerald-500 flex items-center justify-center text-white shadow-lg shadow-blue-600/25">
            <Wallet className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            MoneyFlow
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            ระบบจัดการการเงินส่วนตัว ซิงก์ข้อมูลเรียลไทม์ทุกอุปกรณ์
          </p>
        </div>

        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl shadow-slate-900/5 p-6 sm:p-8 space-y-5">
          <div className="space-y-2 text-center">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              เข้าสู่ระบบบัญชีของคุณ
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              ล็อกอินด้วยบัญชี Google เดียวกันบนมือถือ แท็บเล็ต หรือคอมพิวเตอร์ ข้อมูลรายรับ–รายจ่ายจะซิงก์ตรงกันทันที
            </p>
          </div>

          <button
            type="button"
            disabled={signingIn}
            onClick={handleGoogleLogin}
            className="w-full min-h-[50px] rounded-2xl bg-gradient-to-r from-blue-600 to-emerald-600 hover:from-blue-700 hover:to-emerald-700 disabled:opacity-60 text-white text-sm font-semibold shadow-md shadow-blue-600/20 flex items-center justify-center gap-2.5 transition-all active:scale-[0.99]"
          >
            {signingIn ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>กำลังเข้าสู่ระบบ...</span>
              </>
            ) : (
              <>
                <svg className="w-5 h-5 bg-white rounded-full p-0.5" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                <span>เข้าสู่ระบบด้วย Google</span>
              </>
            )}
          </button>

          {signInNeedsBrowser && (
            <a
              href={standaloneSignInUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[44px] rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open in Browser to Sign In</span>
            </a>
          )}

          <Link
            href="/"
            className="w-full min-h-[42px] rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-center"
          >
            กลับไปหน้าหลัก
          </Link>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2.5">
              <Cloud className="w-4 h-4 text-blue-600 shrink-0" />
              <span>ซิงก์ข้อมูลข้ามหลายเครื่องอัตโนมัติผ่าน Cloud Firestore</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>รองรับ iPhone, Android, iPad และคอมพิวเตอร์</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>ข้อมูลส่วนตัว 100% แยกเก็บเฉพาะบัญชีของคุณเท่านั้น</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
