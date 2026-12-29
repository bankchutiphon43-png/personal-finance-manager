import { NextResponse } from "next/server";
import {
  listAccounts,
  listBudgets,
  listCategories,
  listSavingsGoals,
  listSavingsTransactions,
  listTitlePresets,
  listTransactions,
} from "@/lib/db/repository";
import { handleApiError, requireApiUser } from "@/lib/api-helpers";

export async function GET() {
  try {
    const { user, errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;

    const [
      accounts,
      categories,
      transactions,
      budgets,
      savings_goals,
      savings_transactions,
      title_presets,
    ] = await Promise.all([
      listAccounts(user.id),
      listCategories(user.id),
      listTransactions(user.id),
      listBudgets(user.id),
      listSavingsGoals(user.id),
      listSavingsTransactions(user.id),
      listTitlePresets(user.id),
    ]);

    return NextResponse.json({
      user,
      accounts,
      categories,
      transactions,
      budgets,
      savings_goals,
      savings_transactions,
      title_presets,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
