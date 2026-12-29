import { NextResponse } from "next/server";
import { createSavingsGoal, listSavingsGoals } from "@/lib/db/repository";
import { savingsGoalSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function GET() {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const goals = await listSavingsGoals(user.id);
    return NextResponse.json({ goals });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const body = await request.json();
    const parsed = savingsGoalSchema.parse({
      ...body,
      target_amount: Number(body.target_amount),
      target_date: body.target_date || null,
      linked_account_id: body.linked_account_id || null,
    });
    const goal = await createSavingsGoal(user.id, parsed);
    return NextResponse.json({ goal }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
