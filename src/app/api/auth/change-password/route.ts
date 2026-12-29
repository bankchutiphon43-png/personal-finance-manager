import { NextResponse } from "next/server";
import { z } from "zod";
import { changeOwnPassword, getAuthUser } from "@/lib/auth/session";

const changePasswordSchema = z.object({
  current_password: z.string().min(1, "กรุณากรอกรหัสผ่านปัจจุบัน"),
  new_password: z.string().min(6, "รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร").max(128),
});

export async function POST(request: Request) {
  try {
    const user = await getAuthUser();
    if (!user) {
      return NextResponse.json({ error: "กรุณาเข้าสู่ระบบก่อนใช้งาน" }, { status: 401 });
    }
    const body = await request.json();
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    await changeOwnPassword(user, parsed.data.current_password, parsed.data.new_password);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "เปลี่ยนรหัสผ่านไม่สำเร็จ" },
      { status: 400 }
    );
  }
}
