import { expenseIdSchema } from "@/lib/ids"
import type { AdminExpense } from "@/server/queries/finances"

export function adminExpense({
  id = "hosting",
  ...overrides
}: Partial<Omit<AdminExpense, "id">> & { id?: string } = {}): AdminExpense {
  return {
    id: expenseIdSchema.parse(id),
    version: "v1",
    name: "Hébergement web",
    company: null,
    usage: "PRO",
    category: "LOGICIEL",
    frequency: "MENSUEL",
    amountCents: 10800,
    firstChargeOn: new Date("2026-09-01"),
    endsOn: null,
    notes: null,
    purchases: [],
    ...overrides,
  }
}
