import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getAuthUser } from "@/lib/auth/session";
import type { UserProfile } from "@/types/finance";

export async function requireApiUser(): Promise<
  { user: UserProfile; errorResponse: null } | { user: null; errorResponse: NextResponse }
> {
  const user = await getAuthUser();
  if (!user) {
    return {
      user: null,
      errorResponse: NextResponse.json({ error: "กรุณาเข้าสู่ระบบก่อนใช้งาน" }, { status: 401 }),
    };
  }
  return { user, errorResponse: null };
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof ZodError) {
    const first = err.errors[0];
    return NextResponse.json(
      { error: first?.message || "ข้อมูลที่ส่งมาไม่ถูกต้อง", details: err.errors },
      { status: 400 }
    );
  }
  const message = err instanceof Error ? err.message : "เกิดข้อผิดพลาดภายในระบบ";
  const status = message.includes("ไม่พบ") ? 404 : message.includes("ไม่ถูกต้อง") ? 400 : 500;
  return NextResponse.json({ error: message }, { status });
}
