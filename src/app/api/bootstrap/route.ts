import { NextResponse } from "next/server";
import {
  listAccounts,
  listBillPresets,
  listBudgets,
  listCategories,
  listDebtPayments,
  listDebts,
  listMonthlyBills,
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
      debts,
      debt_payments,
      monthly_bills,
      bill_presets,
    ] = await Promise.all([
      listAccounts(user.id),
      listCategories(user.id),
      listTransactions(user.id),
      listBudgets(user.id),
      listSavingsGoals(user.id),
      listSavingsTransactions(user.id),
      listTitlePresets(user.id),
      listDebts(user.id),
      listDebtPayments(user.id),
      listMonthlyBills(user.id),
      listBillPresets(user.id),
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
      debts,
      debt_payments,
      monthly_bills,
      bill_presets,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
