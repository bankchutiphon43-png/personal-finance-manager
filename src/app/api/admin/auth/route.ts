import { NextResponse } from "next/server";
import { z } from "zod";
import {
  changeAdminPasscode,
  clearAdminSessionCookie,
  isAdminAuthenticated,
  setAdminSessionCookie,
  setupAdminPasscode,
  verifyAdminPasscode,
} from "@/lib/auth/admin";

const adminAuthSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("setup"),
    passcode: z.string().min(6, "รหัสแอดมินต้องมีอย่างน้อย 6 ตัวอักษร").max(128),
  }),
  z.object({
    action: z.literal("login"),
    passcode: z.string().min(1, "กรุณากรอกรหัสแอดมิน"),
  }),
  z.object({
    action: z.literal("change-passcode"),
    current_passcode: z.string().min(1, "กรุณากรอกรหัสแอดมินปัจจุบัน"),
    new_passcode: z.string().min(6, "รหัสแอดมินใหม่ต้องมีอย่างน้อย 6 ตัวอักษร").max(128),
  }),
]);

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = adminAuthSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    if (parsed.data.action === "setup") {
      setupAdminPasscode(parsed.data.passcode);
      await setAdminSessionCookie();
      return NextResponse.json({ ok: true });
    }

    if (parsed.data.action === "login") {
      if (!verifyAdminPasscode(parsed.data.passcode)) {
        return NextResponse.json(
          { error: "รหัสแอดมินไม่ถูกต้อง กรุณาลองใหม่" },
          { status: 401 }
        );
      }
      await setAdminSessionCookie();
      return NextResponse.json({ ok: true });
    }

    const authed = await isAdminAuthenticated();
    if (!authed) {
      return NextResponse.json(
        { error: "กรุณายืนยันรหัสแอดมินก่อนเปลี่ยนรหัส" },
        { status: 401 }
      );
    }
    changeAdminPasscode(parsed.data.current_passcode, parsed.data.new_passcode);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ไม่สามารถดำเนินการได้" },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  await clearAdminSessionCookie();
  return NextResponse.json({ ok: true });
}
