import { tz } from "@date-fns/tz"
import { addMonths, differenceInCalendarMonths } from "date-fns"
import {
  Activity,
  Blocks,
  Briefcase,
  House,
  Landmark,
  MapPin,
  ShieldCheck,
  Smartphone,
  Store,
  Trophy,
  User,
} from "lucide-react"

import type {
  Expense,
  ExpenseCategory,
  ExpenseFrequency,
  ExpenseUsage,
} from "@/generated/prisma/client"
import { DAY_MS } from "@/lib/date-time"
import type { IconComponent } from "@/lib/icons"
import { sum } from "@/lib/sum"

// Tous les jours sont ceux des colonnes `@db.Date` : minuit UTC.
export type ExpenseLine = Readonly<
  Pick<Expense, "frequency" | "amountCents" | "firstChargeOn" | "endsOn">
>

export const EXPENSE_USAGES = ["PERSO", "PRO"] as const satisfies readonly ExpenseUsage[]

export const EXPENSE_CATEGORIES = [
  "LOGEMENT",
  "ALIMENTATION",
  "TRANSPORT",
  "ASSURANCE",
  "SANTE",
  "LOISIRS",
  "TELECOM",
  "LOGICIEL",
  "IMPOT",
  "AUTRE",
] as const satisfies readonly ExpenseCategory[]

export const EXPENSE_FREQUENCIES = [
  "HEBDOMADAIRE",
  "MENSUEL",
  "TRIMESTRIEL",
  "SEMESTRIEL",
  "ANNUEL",
] as const satisfies readonly ExpenseFrequency[]

export const EXPENSE_USAGE_LABELS: Record<ExpenseUsage, string> = {
  PERSO: "Perso",
  PRO: "Pro",
}

export const EXPENSE_USAGE_ICONS: Record<ExpenseUsage, IconComponent> = {
  PERSO: User,
  PRO: Briefcase,
}

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  LOGEMENT: "Logement",
  ALIMENTATION: "Alimentation",
  TRANSPORT: "Transport",
  ASSURANCE: "Assurance",
  SANTE: "Santé",
  LOISIRS: "Loisirs",
  TELECOM: "Télécom",
  LOGICIEL: "Logiciel",
  IMPOT: "Impôt",
  AUTRE: "Autre",
}

export const EXPENSE_CATEGORY_ICONS: Record<ExpenseCategory, IconComponent | null> = {
  LOGEMENT: House,
  ALIMENTATION: Store,
  TRANSPORT: MapPin,
  ASSURANCE: ShieldCheck,
  SANTE: Activity,
  LOISIRS: Trophy,
  TELECOM: Smartphone,
  LOGICIEL: Blocks,
  IMPOT: Landmark,
  AUTRE: null,
}

export const EXPENSE_FREQUENCY_LABELS: Record<ExpenseFrequency, string> = {
  HEBDOMADAIRE: "Hebdomadaire",
  MENSUEL: "Mensuel",
  TRIMESTRIEL: "Trimestriel",
  SEMESTRIEL: "Semestriel",
  ANNUEL: "Annuel",
}

export const EXPENSE_FIELD_LABELS = {
  // En-tête de la première colonne, qui nomme la fiche entière.
  expense: "Ligne",
  name: "Nom",
  company: "Entreprise",
  usage: "Usage",
  category: "Catégorie",
  frequency: "Fréquence",
  amount: "Montant",
  monthly: "Par mois",
  yearly: "Par an",
  nextCharge: "Prochain prélèvement",
  firstChargeOn: "Premier prélèvement",
  endsOn: "Fin",
  notes: "Notes",
  purchases: "Achats liés",
} as const

export const OCCURRENCES_PER_YEAR: Record<ExpenseFrequency, number> = {
  HEBDOMADAIRE: 52,
  MENSUEL: 12,
  TRIMESTRIEL: 4,
  SEMESTRIEL: 2,
  ANNUEL: 1,
}

// date-fns compterait sinon les mois dans le fuseau du runtime.
const UTC = tz("UTC")

const WEEK_MS = 7 * DAY_MS

interface NamedExpense {
  readonly id: string
  readonly name: string
}

// Tri en français ici : la base range « Électricité » après « Taxe foncière ».
export function compareExpenseNames(a: NamedExpense, b: NamedExpense): number {
  return a.name.localeCompare(b.name, "fr") || a.id.localeCompare(b.id)
}

// Une dépense terminée n'est plus proposée à un achat : celle qu'il porte déjà reste dans sa liste.
export function withCurrentExpense<T extends NamedExpense>(
  options: readonly T[],
  current: T | null,
): readonly T[] {
  return current === null || options.some(({ id }) => id === current.id)
    ? options
    : [...options, current].toSorted(compareExpenseNames)
}

export function isActiveExpense(line: Pick<ExpenseLine, "endsOn">, today: Date): boolean {
  return line.endsOn === null || line.endsOn >= today
}

// Le premier prélèvement n'entre pas dans un coût.
type ExpenseCost = Omit<ExpenseLine, "firstChargeOn">

export function yearlyCostCents(line: ExpenseCost, today: Date): number | null {
  return isActiveExpense(line, today)
    ? line.amountCents * OCCURRENCES_PER_YEAR[line.frequency]
    : null
}

export function monthlyFromYearlyCents(yearlyCents: number): number {
  return Math.round(yearlyCents / 12)
}

export function monthlyCostCents(line: ExpenseCost, today: Date): number | null {
  const yearly = yearlyCostCents(line, today)
  return yearly === null ? null : monthlyFromYearlyCents(yearly)
}

// Les mois s'ajoutent à la première date, pas à l'échéance précédente : un 31 ramené au 30 revient au 31.
function firstOccurrenceFrom(first: Date, frequency: ExpenseFrequency, from: Date): Date {
  if (frequency === "HEBDOMADAIRE") {
    const weeks = Math.max(0, Math.ceil((from.getTime() - first.getTime()) / WEEK_MS))
    return new Date(first.getTime() + weeks * WEEK_MS)
  }
  const step = 12 / OCCURRENCES_PER_YEAR[frequency]
  const elapsed = differenceInCalendarMonths(from, first, { in: UTC })
  const steps = Math.max(0, Math.floor(elapsed / step))
  const occurrence = (count: number) =>
    new Date(addMonths(first, count * step, { in: UTC }).getTime())
  const candidate = occurrence(steps)
  return candidate >= from ? candidate : occurrence(steps + 1)
}

export function nextChargeOn(line: ExpenseLine, today: Date): Date | null {
  if (line.firstChargeOn === null || !isActiveExpense(line, today)) return null
  const next = firstOccurrenceFrom(line.firstChargeOn, line.frequency, today)
  return line.endsOn !== null && next > line.endsOn ? null : next
}

// Une dépense terminée n'entre dans aucun total.
export function totalYearlyCostCents(lines: readonly ExpenseLine[], today: Date): number {
  return sum(lines.map((line) => yearlyCostCents(line, today) ?? 0))
}

// Arrondi une seule fois, sur le total : la somme des coûts par mois arrondis dériverait.
export function vitalMinimumCents(lines: readonly ExpenseLine[], today: Date): number {
  return monthlyFromYearlyCents(totalYearlyCostCents(lines, today))
}
