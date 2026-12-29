import { NextResponse } from "next/server";
import { getAdminStatus } from "@/lib/auth/admin";

export async function GET() {
  try {
    const status = await getAdminStatus();
    return NextResponse.json(status);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "ไม่สามารถตรวจสอบสถานะผู้ดูแลระบบได้" },
      { status: 500 }
    );
  }
}
