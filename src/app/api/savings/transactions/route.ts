import { NextResponse } from "next/server";
import {
  createSavingsTransaction,
  listSavingsTransactions,
} from "@/lib/db/repository";
import { savingsTransactionSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function GET() {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const transactions = await listSavingsTransactions(user.id);
    return NextResponse.json({ transactions });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const body = await request.json();
    const parsed = savingsTransactionSchema.parse({
      ...body,
      amount: Number(body.amount),
      account_id: body.account_id || null,
    });
    const transaction = await createSavingsTransaction(user.id, parsed);
    return NextResponse.json({ transaction }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
