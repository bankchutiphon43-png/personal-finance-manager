import { NextResponse } from "next/server";
import { deleteAccount, updateAccount } from "@/lib/db/repository";
import { accountSchema } from "@/lib/validators";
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
    const parsed = accountSchema.parse({
      ...body,
      balance: Number(body.balance ?? 0),
    });
    const account = await updateAccount(user.id, id, parsed);
    return NextResponse.json({ account });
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
    await deleteAccount(user.id, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
