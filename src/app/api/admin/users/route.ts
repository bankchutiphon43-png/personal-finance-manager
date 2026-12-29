import { NextResponse } from "next/server";
import { z } from "zod";
import {
  adminCreateUser,
  adminListUsers,
  isAdminAuthenticated,
} from "@/lib/auth/admin";

const createUserSchema = z.object({
  full_name: z.string().trim().min(1, "กรุณากรอกชื่อ-นามสกุล").max(80),
  email: z.string().email("รูปแบบอีเมลไม่ถูกต้อง"),
  password: z.string().min(6, "รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร").max(128),
});

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: "กรุณาเข้าสู่โหมดแอดมินก่อนใช้งาน" }, { status: 401 });
    }
    const users = adminListUsers();
    return NextResponse.json({ users });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ไม่สามารถดึงรายชื่อผู้ใช้ได้" },
      { status: 400 }
    );
  }
}

export async function POST(request: Request) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: "กรุณาเข้าสู่โหมดแอดมินก่อนใช้งาน" }, { status: 401 });
    }
    const body = await request.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }
    const user = adminCreateUser(parsed.data);
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ไม่สามารถสร้างบัญชีผู้ใช้ได้" },
      { status: 400 }
    );
  }
}
