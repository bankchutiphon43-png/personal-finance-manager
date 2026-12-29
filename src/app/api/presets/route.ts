import { NextResponse } from "next/server";
import { listTitlePresets, upsertTitlePreset } from "@/lib/db/repository";
import { titlePresetSchema } from "@/lib/validators";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function GET() {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const title_presets = await listTitlePresets(user.id);
    return NextResponse.json({ title_presets });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;
    const body = await request.json();
    const parsed = titlePresetSchema.parse(body);
    const preset = await upsertTitlePreset(user.id, parsed);
    return NextResponse.json({ preset }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
