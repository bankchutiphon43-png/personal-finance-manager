import { NextResponse } from "next/server";
import { copyRecurringBillsFromPrevMonth } from "@/lib/db/repository";
import { copyRecurringBillsSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function POST(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const body = await request.json();
    const { month } = copyRecurringBillsSchema.parse(body);
    const created = await copyRecurringBillsFromPrevMonth(user.id, month);
    return NextResponse.json({ created, count: created.length }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
