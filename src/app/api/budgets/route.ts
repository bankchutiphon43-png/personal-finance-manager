import { NextResponse } from "next/server";
import { listBudgets, upsertBudget } from "@/lib/db/repository";
import { budgetSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function GET(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const url = new URL(request.url);
    const month = url.searchParams.get("month") || undefined;
    const budgets = await listBudgets(user.id, month);
    return NextResponse.json({ budgets });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const body = await request.json();
    const parsed = budgetSchema.parse({
      ...body,
      amount: Number(body.amount),
      alert_threshold: Number(body.alert_threshold ?? 80),
      category_id: body.category_id || null,
    });
    const budget = await upsertBudget(user.id, parsed);
    return NextResponse.json({ budget }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
