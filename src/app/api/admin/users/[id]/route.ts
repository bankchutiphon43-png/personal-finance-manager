import { NextResponse } from "next/server";
import { z } from "zod";
import {
  adminDeleteUser,
  adminResetUserPassword,
  adminUpdateUser,
  isAdminAuthenticated,
} from "@/lib/auth/admin";

const patchUserSchema = z.object({
  new_password: z.string().min(6, "รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร").max(128).optional(),
  full_name: z.string().trim().min(1, "กรุณากรอกชื่อ-นามสกุล").max(80).optional(),
  email: z.string().email("รูปแบบอีเมลไม่ถูกต้อง").optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: "กรุณาเข้าสู่โหมดแอดมินก่อนใช้งาน" }, { status: 401 });
    }
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "ข้อมูลไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    if (parsed.data.new_password) {
      adminResetUserPassword(id, parsed.data.new_password);
    }
    if (parsed.data.full_name !== undefined || parsed.data.email !== undefined) {
      adminUpdateUser(id, {
        full_name: parsed.data.full_name,
        email: parsed.data.email,
      });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ไม่สามารถอัปเดตข้อมูลผู้ใช้ได้" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json({ error: "กรุณาเข้าสู่โหมดแอดมินก่อนใช้งาน" }, { status: 401 });
    }
    const { id } = await context.params;
    adminDeleteUser(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ไม่สามารถลบบัญชีผู้ใช้ได้" },
      { status: 400 }
    );
  }
}
