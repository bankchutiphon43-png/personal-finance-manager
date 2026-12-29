import { NextResponse } from "next/server";
import { createAccount, listAccounts } from "@/lib/db/repository";
import { accountSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function GET() {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const accounts = await listAccounts(user.id);
    return NextResponse.json({ accounts });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const body = await request.json();
    const parsed = accountSchema.parse({
      ...body,
      balance: Number(body.balance ?? 0),
    });
    const account = await createAccount(user.id, parsed);
    return NextResponse.json({ account }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
