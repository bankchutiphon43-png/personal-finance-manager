import { NextResponse } from "next/server";
import { listBillPresets, upsertBillPreset } from "@/lib/db/repository";
import { billPresetSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function GET() {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const bill_presets = await listBillPresets(user.id);
    return NextResponse.json({ bill_presets });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const body = await request.json();
    const parsed = billPresetSchema.parse(body);
    const preset = await upsertBillPreset(user.id, parsed);
    return NextResponse.json({ preset }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
