import { NextResponse } from "next/server";
import { createTransaction, listTransactions } from "@/lib/db/repository";
import { transactionSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";
import type { TransactionType } from "@/types/finance";

export async function GET(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const url = new URL(request.url);
    const transactions = await listTransactions(user.id, {
      search: url.searchParams.get("search") || undefined,
      type: (url.searchParams.get("type") as TransactionType | "all" | null) || undefined,
      category_id: url.searchParams.get("category_id") || undefined,
      account_id: url.searchParams.get("account_id") || undefined,
      person_name: url.searchParams.get("person_name") || undefined,
      start_date: url.searchParams.get("start_date") || undefined,
      end_date: url.searchParams.get("end_date") || undefined,
    });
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
    const parsed = transactionSchema.parse({
      ...body,
      amount: Number(body.amount),
    });
    const { transaction, deduplicated } = await createTransaction(user.id, parsed);
    return NextResponse.json(
      { transaction, deduplicated },
      { status: deduplicated ? 200 : 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
