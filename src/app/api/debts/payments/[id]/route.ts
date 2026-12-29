import { NextResponse } from "next/server";
import { deleteDebtPayment } from "@/lib/db/repository";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const { id } = await context.params;
    await deleteDebtPayment(user.id, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
