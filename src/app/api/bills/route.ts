import { NextResponse } from "next/server";
import { createMonthlyBill, listMonthlyBills } from "@/lib/db/repository";
import { monthlyBillSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function GET() {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const bills = await listMonthlyBills(user.id);
    return NextResponse.json({ monthly_bills: bills });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const body = await request.json();
    const parsed = monthlyBillSchema.parse(body);
    const bill = await createMonthlyBill(user.id, parsed);
    return NextResponse.json({ bill }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
