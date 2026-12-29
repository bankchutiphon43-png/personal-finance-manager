import { NextResponse } from "next/server";
import { z } from "zod";
import { adminResetPasswordByEmail } from "@/lib/auth/admin";

const forgotPasswordSchema = z.object({
  email: z.string().email("รูปแบบอีเมลไม่ถูกต้อง"),
  admin_passcode: z.string().min(1, "กรุณากรอกรหัสแอดมิน"),
  new_password: z.string().min(6, "รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร").max(128),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = forgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const result = adminResetPasswordByEmail(
      parsed.data.email,
      parsed.data.admin_passcode,
      parsed.data.new_password
    );
    return NextResponse.json({ ok: true, user: result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ไม่สามารถรีเซ็ตรหัสผ่านได้" },
      { status: 400 }
    );
  }
}
