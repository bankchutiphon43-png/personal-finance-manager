import { NextResponse } from "next/server";
import { loginUser } from "@/lib/auth/session";
import { loginSchema } from "@/lib/validators";
import { handleApiError } from "@/lib/api-helpers";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginSchema.parse(body);
    const user = await loginUser(parsed);
    return NextResponse.json({ user });
  } catch (err) {
    return handleApiError(err);
  }
}
