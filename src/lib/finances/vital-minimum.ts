import { monthlyExpensesCents, type ExpenseLine } from "./expenses"
import { owedMonthlyCents, type LoanLine } from "./loans"

// Les mensualités sont en centimes entiers : les ajouter n'arrondit pas une seconde fois.
export function vitalMinimumCents(
  expenses: readonly ExpenseLine[],
  loans: readonly LoanLine[],
  today: Date,
): number {
  return monthlyExpensesCents(expenses, today) + owedMonthlyCents(loans, today)
}
