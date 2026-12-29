import { NextResponse } from "next/server";
import { createDebt, listDebts } from "@/lib/db/repository";
import { debtSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function GET() {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const debts = await listDebts(user.id);
    return NextResponse.json({ debts });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const body = await request.json();
    const parsed = debtSchema.parse(body);
    const debt = await createDebt(user.id, {
      ...parsed,
      due_date: parsed.due_date || null,
    });
    return NextResponse.json({ debt }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
