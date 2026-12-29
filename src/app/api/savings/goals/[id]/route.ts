import { NextResponse } from "next/server";
import { deleteSavingsGoal, updateSavingsGoal } from "@/lib/db/repository";
import { savingsGoalSchema } from "@/lib/validators";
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
    const parsed = savingsGoalSchema.parse({
      ...body,
      target_amount: Number(body.target_amount),
      target_date: body.target_date || null,
      linked_account_id: body.linked_account_id || null,
    });
    const goal = await updateSavingsGoal(user.id, id, parsed);
    return NextResponse.json({ goal });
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
    await deleteSavingsGoal(user.id, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
