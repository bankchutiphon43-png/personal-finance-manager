import { NextResponse } from "next/server";
import { createDebtPayment, listDebtPayments } from "@/lib/db/repository";
import { debtPaymentSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function GET() {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const debt_payments = await listDebtPayments(user.id);
    return NextResponse.json({ debt_payments });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const body = await request.json();
    const parsed = debtPaymentSchema.parse(body);
    const payment = await createDebtPayment(user.id, parsed);
    return NextResponse.json({ payment }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
