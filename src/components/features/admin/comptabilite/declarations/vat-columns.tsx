import type { ReactNode } from "react"

import { declarationColumns } from "@/components/features/admin/comptabilite/declarations/declaration-columns"
import {
  VAT_DEFAULT_COLUMNS,
  VAT_PERIOD_WIDTH,
} from "@/components/features/admin/comptabilite/declarations/declaration-table-widths"
import { DriftAmount } from "@/components/features/admin/comptabilite/declarations/DriftAmount"
import { LinkedPurchases } from "@/components/features/admin/comptabilite/LinkedPurchases"
import type { Column } from "@/components/features/admin/table/DataTable"
import { AMOUNT_COLUMN, enumFacet } from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import {
  deductibleFigure,
  isDeposit,
  selfAssessedFigure,
  vatDrift,
  vatYear,
  type VatRow,
} from "@/lib/comptabilite/declaration-views"
import {
  DECLARATION_FIELD_LABELS as LABELS,
  VAT_DECLARATION_KIND_LABELS,
  vatPeriodLabel,
  vatPeriodTitle,
} from "@/lib/comptabilite/declarations"
import { formatEuroCents } from "@/lib/currency"
import { keysOf } from "@/lib/keys-of"
import type { AdminVatPeriod } from "@/server/queries/comptabilite"

// La table écrit au centime, la vue détail à l'euro.
type Format = (cents: number) => string

// `text` : ce que la vue écrit à la place du seul montant.
function frozenFigure(
  declaredCents: number,
  currentCents: number | undefined,
  format: Format,
  text: ReactNode = format(declaredCents),
) {
  return <DriftAmount drift={vatDrift(declaredCents, currentCents, format)}>{text}</DriftAmount>
}

export const vatBase = ({ baseCents, drift }: AdminVatPeriod, format: Format) =>
  frozenFigure(baseCents, drift?.currentBaseCents, format)

export const vatCollected = ({ collectedCents, drift }: AdminVatPeriod, format: Format) =>
  frozenFigure(collectedCents, drift?.currentCollectedCents, format)

export function vatSelfAssessed(period: AdminVatPeriod, format: Format, text?: ReactNode) {
  const figure = selfAssessedFigure(period)
  return figure && frozenFigure(figure.declaredCents, figure.currentCents, format, text)
}

export function vatDeductible(period: AdminVatPeriod, format: Format, text?: ReactNode) {
  const figure = deductibleFigure(period)
  return figure && frozenFigure(figure.declaredCents, figure.currentCents, format, text)
}

export const vatDepositsImputed = ({ depositsImputedCents }: AdminVatPeriod, format: Format) =>
  depositsImputedCents === 0 ? null : format(depositsImputedCents)

// Négatif, c'est un crédit de TVA : le montant reste signé et le dit.
export function vatPayable({ payableCents }: AdminVatPeriod, format: Format) {
  if (payableCents >= 0) return format(payableCents)
  return (
    <span className="flex flex-col">
      {format(payableCents)}
      <span className="text-xs text-muted-foreground">Crédit</span>
    </span>
  )
}

// Une cellule qu'un acompte 3514 laisse vide.
const returnOnly = (
  pick: (row: VatRow) => number | null,
  render: (row: VatRow, format: Format) => ReactNode,
) => ({
  ...AMOUNT_COLUMN,
  sortValue: (row: VatRow) => (isDeposit(row) ? -1 : (pick(row) ?? -1)),
  cell: (row: VatRow) => (isDeposit(row) ? null : render(row, formatEuroCents)),
})

export function vatColumns(): Column<VatRow>[] {
  return declarationColumns<VatRow>({
    visibleByDefault: VAT_DEFAULT_COLUMNS,
    yearOf: vatYear,
    period: {
      key: "period",
      header: LABELS.period,
      width: VAT_PERIOD_WIDTH,
      identity: true,
      sortValue: (row) => row.periodStart.getTime(),
      // Toujours affichée : elle porte la recherche, qu'une colonne masquée perdrait.
      searchValue: (row) =>
        [vatPeriodLabel(row), ...row.invoices.map(({ number }) => number)].join(" "),
      cell: (row) => (
        <TitleCell title={vatPeriodTitle(row)} subtitle={VAT_DECLARATION_KIND_LABELS[row.kind]} />
      ),
    },
    amounts: (column) => [
      column("purchases", {
        cell: (row) => <LinkedPurchases purchases={row.purchases} max={1} />,
      }),
      column(
        "base",
        returnOnly((row) => row.baseCents, vatBase),
      ),
      column(
        "collected",
        returnOnly((row) => row.collectedCents, vatCollected),
      ),
      column(
        "selfAssessed",
        returnOnly((row) => row.selfAssessedCents, vatSelfAssessed),
      ),
      column(
        "deductible",
        returnOnly((row) => row.deductibleCents, vatDeductible),
      ),
      column(
        "depositsImputed",
        returnOnly((row) => row.depositsImputedCents, vatDepositsImputed),
      ),
      column("payable", {
        ...AMOUNT_COLUMN,
        sortValue: (row) => row.payableCents,
        cell: (row) => vatPayable(row, formatEuroCents),
      }),
    ],
  })
}

// Seuls les types présents se filtrent.
export function vatTypeFacet(rows: readonly VatRow[]) {
  const kinds = keysOf(VAT_DECLARATION_KIND_LABELS).filter((kind) =>
    rows.some((row) => row.kind === kind),
  )
  return enumFacet(
    "type",
    LABELS.type,
    kinds,
    VAT_DECLARATION_KIND_LABELS,
    (row: VatRow) => row.kind,
  )
}
