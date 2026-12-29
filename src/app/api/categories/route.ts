import { NextResponse } from "next/server";
import { createCategory, listCategories } from "@/lib/db/repository";
import { categorySchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function GET() {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const categories = await listCategories(user.id);
    return NextResponse.json({ categories });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const body = await request.json();
    const parsed = categorySchema.parse(body);
    const category = await createCategory(user.id, parsed);
    return NextResponse.json({ category }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
