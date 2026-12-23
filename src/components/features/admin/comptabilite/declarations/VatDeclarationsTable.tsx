"use client"

import { useCallback, useMemo, useState } from "react"
import Link from "next/link"
import { Landmark } from "lucide-react"

import { ClearDeclarationDialog } from "@/components/features/admin/comptabilite/declarations/ClearDeclarationDialog"
import { declarationFacets } from "@/components/features/admin/comptabilite/declarations/declaration-columns"
import { buildVatDetail } from "@/components/features/admin/comptabilite/declarations/declaration-detail"
import type { DeclarationColumnKey } from "@/components/features/admin/comptabilite/declarations/declaration-table-widths"
import {
  vatColumns,
  vatTypeFacet,
} from "@/components/features/admin/comptabilite/declarations/vat-columns"
import { VatDeclarationFormDialog } from "@/components/features/admin/comptabilite/declarations/VatDeclarationFormDialog"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import { DataTable } from "@/components/features/admin/table/DataTable"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import type { Sections } from "@/components/features/admin/table/sections"
import { actionsColumn } from "@/components/features/admin/table/table-cells"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { ADMIN_COMPANIES_PATH } from "@/lib/admin/routes"
import { yearSections } from "@/lib/admin/year-sections"
import {
  vatClearKind,
  vatGroupMeta,
  vatRows,
  vatTotals,
  vatYear,
  type VatRow,
} from "@/lib/comptabilite/declaration-views"
import { vatEditLabel, vatPeriodLabel } from "@/lib/comptabilite/declarations"
import { formatEuroCents } from "@/lib/currency"
import { dateColumnIsoDay } from "@/lib/date-time"
import type { CompanyId } from "@/lib/ids"
import { clearVatDeclarationAction } from "@/server/actions/declarations"
import type { VatDeclarationsData } from "@/server/queries/comptabilite"

const SECTIONS: Sections<VatRow, DeclarationColumnKey> = {
  ...yearSections(vatYear),
  meta: vatGroupMeta,
}

function footer(rows: readonly VatRow[]) {
  const totals = vatTotals(rows)
  return {
    base: formatEuroCents(totals.baseCents),
    collected: formatEuroCents(totals.collectedCents),
    deductible: formatEuroCents(totals.deductibleCents),
    payable: formatEuroCents(totals.payableCents),
  }
}

// La périodicité se saisit sur la fiche de l'entreprise de l'éditeur.
function MissingFrequencyAlert({ publisherCompanyId }: { publisherCompanyId: CompanyId | null }) {
  const company = "la fiche de votre entreprise"
  return (
    <Alert variant="warning">
      <AlertTitle>Périodicité des CA3 manquante</AlertTitle>
      <AlertDescription>
        Renseignez-la sur{" "}
        {publisherCompanyId ? (
          <Link href={`${ADMIN_COMPANIES_PATH}/${publisherCompanyId}`} prefetch={false}>
            {company}
          </Link>
        ) : (
          company
        )}{" "}
        pour voir vos déclarations.
      </AlertDescription>
    </Alert>
  )
}

interface Props {
  data: VatDeclarationsData
  today: Date
  publisherCompanyId: CompanyId | null
}

export function VatDeclarationsTable({
  data: { periods, regimeIncomplete, vatLiable },
  today,
  publisherCompanyId,
}: Props) {
  // Survit à la désélection : « Modifier » ferme la vue détail avant d'ouvrir le formulaire.
  const [edited, setEdited] = useState<VatRow | null>(null)
  const rows = useMemo(() => vatRows(periods, today), [periods, today])
  const build = useCallback(
    (row: VatRow) =>
      buildVatDetail(row, {
        onEdit: () => {
          setEdited(row)
        },
      }),
    [],
  )
  const { open: openDetail, dialog } = useRowDetail({ rows, build })
  const columns = useMemo(
    () => [
      ...vatColumns(),
      actionsColumn<VatRow>((row) => (
        <>
          <EditRowButton
            label={vatEditLabel(row)}
            onClick={() => {
              setEdited(row)
            }}
          />
          {row.record ? (
            <ClearDeclarationDialog
              periodLabel={vatPeriodLabel(row)}
              kind={vatClearKind(row)}
              onDelete={() =>
                clearVatDeclarationAction(row.kind, dateColumnIsoDay(row.periodStart))
              }
            />
          ) : null}
        </>
      )),
    ],
    [],
  )
  const facets = useMemo(() => declarationFacets(rows, vatYear, [vatTypeFacet(rows)]), [rows])

  return (
    <>
      {regimeIncomplete ? <MissingFrequencyAlert publisherCompanyId={publisherCompanyId} /> : null}
      <DataTable
        rows={rows}
        columns={columns}
        getRowId={(row) => row.id}
        sections={SECTIONS}
        footer={footer}
        onRowClick={openDetail}
        rowLabel={(row) => `TVA, ${vatPeriodLabel(row)}`}
        facets={facets}
        searchPlaceholder="Rechercher une période"
        noun="déclaration"
        empty={{
          icon: Landmark,
          title: "Aucune déclaration de TVA",
          description: vatLiable
            ? "La première période apparaîtra une fois écoulée."
            : "Votre entreprise est en franchise en base de TVA.",
        }}
      />
      {dialog}
      {edited ? (
        <VatDeclarationFormDialog
          key={edited.id}
          period={edited}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setEdited(null)
          }}
        />
      ) : null}
    </>
  )
}
