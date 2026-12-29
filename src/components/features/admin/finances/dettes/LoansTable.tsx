"use client"

import { useCallback, useMemo, useState } from "react"

import { useEditableRowDetail } from "@/components/features/admin/detail/use-editable-row-detail"
import { DeleteLoanDialog } from "@/components/features/admin/finances/dettes/DeleteLoanDialog"
import { loanColumns } from "@/components/features/admin/finances/dettes/loan-columns"
import { buildLoanDetail } from "@/components/features/admin/finances/dettes/loan-detail"
import { LoanDocumentDialog } from "@/components/features/admin/finances/dettes/LoanDocumentDialog"
import { LoanFormDialog } from "@/components/features/admin/finances/dettes/LoanFormDialog"
import { LoanPhaseFormDialog } from "@/components/features/admin/finances/dettes/LoanPhaseFormDialog"
import { DataTable } from "@/components/features/admin/table/DataTable"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { actionsColumn, enumFacet } from "@/components/features/admin/table/table-cells"
import { formatEuroCents } from "@/lib/currency"
import { loanFooter } from "@/lib/finances/loan-views"
import {
  LOAN_FIELD_LABELS as LABELS,
  LOAN_KIND_LABELS,
  LOAN_KINDS,
  LOAN_STATUS_LABELS,
  loanStatus,
} from "@/lib/finances/loans"
import { LoanIcon } from "@/lib/icons"
import { keysOf } from "@/lib/keys-of"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminLoan } from "@/server/queries/finances"

// Modale ouverte depuis la vue détail d'un prêt, qui la rouvre à l'enregistrement.
type ChildForm =
  | {
      readonly kind: "phase"
      readonly loan: AdminLoan
      readonly phase: AdminLoan["phases"][number] | null
    }
  | { readonly kind: "document"; readonly loan: AdminLoan }

interface Props {
  // Triés par le serveur.
  loans: readonly AdminLoan[]
  companies: readonly CompanyOption[]
  today: Date
}

export function LoansTable({ loans, companies, today }: Props) {
  const [child, setChild] = useState<ChildForm | null>(null)
  const build = useCallback(
    (
      loan: AdminLoan,
      { onEdit, closeThen }: { onEdit: () => void; closeThen: (next: () => void) => void },
    ) => {
      const openChild = (next: ChildForm) => {
        closeThen(() => {
          setChild(next)
        })
      }
      return buildLoanDetail(loan, today, {
        onEdit,
        onAddPhase: () => {
          openChild({ kind: "phase", loan, phase: null })
        },
        onEditPhase: (phase) => {
          openChild({ kind: "phase", loan, phase })
        },
        onDeposit: () => {
          openChild({ kind: "document", loan })
        },
      })
    },
    [today],
  )
  const { open, openAfterClose, dialog, form, openForm, closeForm, reopenAfterSave } =
    useEditableRowDetail({ rows: loans, build })

  // La ligne relue : absente, le prêt a disparu et sa fiche ne se rouvre pas.
  const current = (loan: AdminLoan) => loans.find((candidate) => candidate.id === loan.id)
  const closeChild = () => {
    setChild(null)
  }
  const reopenChildLoan = (loan: AdminLoan) => {
    const saved = current(loan)
    if (saved) openAfterClose(saved)
  }

  const columns = useMemo(
    () => [
      ...loanColumns(today),
      actionsColumn<AdminLoan>((loan) => (
        <>
          <EditRowButton
            label={`Modifier ${loan.name}`}
            onClick={() => {
              openForm(loan)
            }}
          />
          <DeleteLoanDialog loan={loan} />
        </>
      )),
    ],
    [today, openForm],
  )
  const facets = useMemo(
    () => [
      enumFacet(
        "status",
        LABELS.status,
        keysOf(LOAN_STATUS_LABELS),
        LOAN_STATUS_LABELS,
        (loan: AdminLoan) => loanStatus(loan, today),
      ),
      enumFacet("kind", LABELS.kind, LOAN_KINDS, LOAN_KIND_LABELS, (loan: AdminLoan) => loan.kind),
    ],
    [today],
  )
  const footer = useCallback(
    (filtered: readonly AdminLoan[]) => {
      const totals = loanFooter(filtered, today)
      return {
        balance: formatEuroCents(totals.owedCents),
        payment: formatEuroCents(totals.monthlyCents),
      }
    },
    [today],
  )

  return (
    <>
      <DataTable
        rows={loans}
        columns={columns}
        getRowId={(loan) => loan.id}
        footer={footer}
        onRowClick={open}
        rowLabel={(loan) => loan.name}
        facets={facets}
        searchPlaceholder="Rechercher un prêt, un prêteur"
        noun="prêt"
        empty={{
          icon: LoanIcon,
          title: "Aucun prêt",
          description: "Aucun prêt pour le moment. Enregistrez-en un via le bouton ci-dessus.",
        }}
      />
      {dialog}
      {form?.target ? (
        <LoanFormDialog
          key={form.target.id}
          loan={form.target}
          companies={companies}
          today={today}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) closeForm()
          }}
          onSaved={() => {
            if (form.target) reopenAfterSave(current(form.target))
          }}
        />
      ) : null}
      {child?.kind === "phase" ? (
        <LoanPhaseFormDialog
          loan={child.loan}
          phase={child.phase}
          onClose={closeChild}
          onSaved={() => {
            reopenChildLoan(child.loan)
          }}
        />
      ) : null}
      {child?.kind === "document" ? (
        <LoanDocumentDialog
          loan={child.loan}
          onClose={closeChild}
          onSaved={() => {
            reopenChildLoan(child.loan)
          }}
        />
      ) : null}
    </>
  )
}
