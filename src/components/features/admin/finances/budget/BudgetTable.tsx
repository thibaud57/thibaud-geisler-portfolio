"use client"

import { useCallback, useMemo, useState } from "react"
import { Coins, ExternalLink } from "lucide-react"
import type { Route } from "next"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import { budgetColumns } from "@/components/features/admin/finances/budget/budget-columns"
import { hasBudgetColumn } from "@/components/features/admin/finances/budget/budget-table-widths"
import { DeleteExpenseDialog } from "@/components/features/admin/finances/budget/DeleteExpenseDialog"
import { buildExpenseDetail } from "@/components/features/admin/finances/budget/expense-detail"
import { ExpenseFormDialog } from "@/components/features/admin/finances/budget/ExpenseFormDialog"
import { DataTable } from "@/components/features/admin/table/DataTable"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import type { Sections } from "@/components/features/admin/table/sections"
import { actionsColumn, enumFacet } from "@/components/features/admin/table/table-cells"
import type { Facet } from "@/lib/admin/facets"
import { loanDetailHref, purchaseDetailHref } from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import { formatEuroCents, formatWholeEuros } from "@/lib/currency"
import {
  BUDGET_FREQUENCIES,
  BUDGET_FREQUENCY_LABELS,
  BUDGET_GROUP_LABELS,
  budgetTotals,
  expensesOf,
  groupMeta,
  rowFacts,
  rowGroup,
  showsGroups,
  type BudgetRow,
  type BudgetView,
} from "@/lib/finances/budget-views"
import {
  EXPENSE_FIELD_LABELS as LABELS,
  EXPENSE_USAGE_LABELS,
  EXPENSE_USAGES,
} from "@/lib/finances/expenses"
import { requireOption } from "@/lib/is-one-of"
import { keysOf } from "@/lib/keys-of"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminExpense } from "@/server/queries/finances"

type FacetKey = "usage" | "category" | "frequency"

function OpenRowLink({ label, href }: { label: string; href: Route }) {
  return (
    <RowActionButton aria-label={label} asChild>
      <Link href={href} prefetch={false}>
        <ExternalLink aria-hidden className="size-4" />
      </Link>
    </RowActionButton>
  )
}

function buildFacets(
  view: BudgetView,
  rows: readonly BudgetRow[],
): readonly Facet<BudgetRow, FacetKey>[] {
  // Catégories et fréquences : seules les présentes se filtrent.
  const facts = rows.map(rowFacts)
  const categories = [...new Set(facts.map(({ categoryLabel }) => categoryLabel))].toSorted(
    (a, b) => a.localeCompare(b, "fr"),
  )
  const frequencies = BUDGET_FREQUENCIES.filter((frequency) =>
    facts.some((fact) => fact.frequency === frequency),
  )
  const usage = enumFacet(
    "usage",
    LABELS.usage,
    EXPENSE_USAGES,
    EXPENSE_USAGE_LABELS,
    (row: BudgetRow) => rowFacts(row).usage,
  )

  const facets: readonly Facet<BudgetRow, FacetKey>[] = [
    usage,
    {
      key: "category",
      label: LABELS.category,
      options: categories.map((category) => ({ value: category, label: category })),
      values: (row) => [rowFacts(row).categoryLabel],
    },
    enumFacet(
      "frequency",
      LABELS.frequency,
      frequencies,
      BUDGET_FREQUENCY_LABELS,
      (row: BudgetRow) => rowFacts(row).frequency,
    ),
  ]
  return facets.filter(({ key }) => hasBudgetColumn(view, key))
}

const GROUPS = keysOf(BUDGET_GROUP_LABELS)
const groupRank = (key: string) => GROUPS.indexOf(requireOption(GROUPS, key))

function buildSections(today: Date): Sections<BudgetRow> {
  return {
    key: rowGroup,
    label: (key) => BUDGET_GROUP_LABELS[requireOption(GROUPS, key)],
    compare: (a, b) => groupRank(a) - groupRank(b),
    meta: (rows) => groupMeta(rows, today),
  }
}

interface Props {
  // Celles de la vue, triées par le serveur.
  rows: readonly BudgetRow[]
  companies: readonly CompanyOption[]
  view: BudgetView
  today: Date
}

export function BudgetTable({ rows, companies, view, today }: Props) {
  // Survit à la désélection : « Modifier » ferme la vue détail avant d'ouvrir le formulaire.
  const [formTarget, setFormTarget] = useState<AdminExpense | null>(null)
  const router = useRouter()
  const expenses = useMemo(() => expensesOf(rows), [rows])
  const build = useCallback(
    (expense: AdminExpense) =>
      buildExpenseDetail(expense, today, () => {
        setFormTarget(expense)
      }),
    [today],
  )
  const { open: openDetail, dialog } = useRowDetail({ rows: expenses, build })
  const columns = useMemo(
    () => [
      ...budgetColumns(view, today),
      actionsColumn<BudgetRow>((row) => {
        switch (row.kind) {
          case "expense":
            return (
              <>
                <EditRowButton
                  label={`Modifier ${row.expense.name}`}
                  onClick={() => {
                    setFormTarget(row.expense)
                  }}
                />
                <DeleteExpenseDialog expense={row.expense} />
              </>
            )
          case "loan":
            return (
              <OpenRowLink
                label={`Ouvrir ${row.loan.name} dans Dettes`}
                href={loanDetailHref(row.id)}
              />
            )
          case "purchase":
            return (
              <OpenRowLink
                label={`Ouvrir ${row.purchase.label} dans Achats`}
                href={purchaseDetailHref(row.id)}
              />
            )
          default:
            return assertNever(row)
        }
      }),
    ],
    [view, today],
  )
  const facets = useMemo(() => buildFacets(view, rows), [view, rows])
  const sections = useMemo(
    () => (showsGroups(view) ? buildSections(today) : undefined),
    [view, today],
  )
  const footer = useCallback(
    (filtered: readonly BudgetRow[]) => {
      const totals = budgetTotals(filtered, today)
      return {
        monthly: formatEuroCents(totals.monthlyCents),
        yearly: formatWholeEuros(totals.yearlyCents),
      }
    },
    [today],
  )

  return (
    <>
      <DataTable
        rows={rows}
        columns={columns}
        getRowId={(row) => row.id}
        sections={sections}
        footer={footer}
        onRowClick={(row) => {
          switch (row.kind) {
            case "expense":
              openDetail(row.expense)
              break
            case "loan":
              router.push(loanDetailHref(row.id))
              break
            case "purchase":
              router.push(purchaseDetailHref(row.id))
              break
            default:
              assertNever(row)
          }
        }}
        rowLabel={(row) => rowFacts(row).name}
        facets={facets}
        searchPlaceholder="Rechercher une ligne"
        noun="ligne"
        empty={{
          icon: Coins,
          title: "Aucune ligne",
          // La vue des prêts ne s'alimente pas d'ici : elle renvoie à Dettes.
          description:
            view === "prets"
              ? "Aucun prêt en cours. Enregistrez-en un dans Dettes."
              : "Aucune dépense pour le moment. Enregistrez-en une via le bouton ci-dessus.",
        }}
      />
      {dialog}
      {formTarget ? (
        <ExpenseFormDialog
          key={formTarget.id}
          expense={formTarget}
          companies={companies}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setFormTarget(null)
          }}
        />
      ) : null}
    </>
  )
}
