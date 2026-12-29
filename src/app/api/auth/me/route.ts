import { NextResponse } from "next/server";
import { updateProfile } from "@/lib/auth/session";
import { profileUpdateSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function GET() {
  const { user, errorResponse } = await requireApiUser();
  if (errorResponse) return errorResponse;
  return NextResponse.json({ user });
}

export async function PATCH(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const body = await request.json();
    const parsed = profileUpdateSchema.parse(body);
    const updated = await updateProfile(user.id, parsed);
    return NextResponse.json({ user: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
