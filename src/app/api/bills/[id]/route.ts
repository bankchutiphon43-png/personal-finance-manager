import { NextResponse } from "next/server";
import {
  deleteMonthlyBill,
  payOrUnpayMonthlyBill,
  updateMonthlyBill,
} from "@/lib/db/repository";
import { monthlyBillSchema, payMonthlyBillSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const { id } = await context.params;
    const body = await request.json();

    if (body && (body.action === "pay" || body.action === "unpay" || body.action === "toggle")) {
      const parsed = payMonthlyBillSchema.parse(body);
      const result = await payOrUnpayMonthlyBill(user.id, id, parsed);
      return NextResponse.json(result);
    }

    const parsed = monthlyBillSchema.parse(body);
    const bill = await updateMonthlyBill(user.id, id, parsed);
    return NextResponse.json({ bill });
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
    await deleteMonthlyBill(user.id, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
