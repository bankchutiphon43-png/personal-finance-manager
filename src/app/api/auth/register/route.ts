import { NextResponse } from "next/server";
import { registerUser } from "@/lib/auth/session";
import { registerSchema } from "@/lib/validators";
import { handleApiError } from "@/lib/api-helpers";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = registerSchema.parse(body);
    const user = await registerUser(parsed);
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
