import { NextResponse } from "next/server";
import { deleteDebt, updateDebt } from "@/lib/db/repository";
import { debtSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const { id } = await context.params;
    const body = await request.json();
    const parsed = debtSchema.parse(body);
    const debt = await updateDebt(user.id, id, {
      ...parsed,
      due_date: parsed.due_date || null,
    });
    return NextResponse.json({ debt });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const { id } = await context.params;
    await deleteDebt(user.id, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
