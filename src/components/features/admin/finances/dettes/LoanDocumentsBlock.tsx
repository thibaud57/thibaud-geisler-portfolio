"use client"

import { FileText, Upload } from "lucide-react"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { ItemLine, RowActions, useDeleteItem } from "@/components/features/admin/display/ItemRow"
import { TitledBlock } from "@/components/features/admin/display/TitledBlock"
import { Button } from "@/components/ui/button"
import { buildGuardedAssetUrl } from "@/lib/assets"
import type { LoanId } from "@/lib/ids"
import { deleteLoanDocumentAction } from "@/server/actions/loans"
import type { AdminLoan } from "@/server/queries/finances"

type LoanDocumentRef = AdminLoan["documents"][number]

export function LoanDocumentsBlock({
  loan,
  onDeposit,
}: {
  loan: AdminLoan
  onDeposit: () => void
}) {
  const { documents } = loan

  return (
    <TitledBlock
      title="Documents"
      meta={documents.length > 0 ? String(documents.length) : undefined}
      action={
        <Button type="button" variant="outline" size="sm" onClick={onDeposit}>
          <Upload aria-hidden data-icon="inline-start" />
          Déposer
        </Button>
      }
      count={1}
    >
      <div className="min-w-0 text-sm">
        {documents.length === 0 ? (
          <EmptyValue />
        ) : (
          <ul className="flex flex-col gap-1">
            {documents.map((document) => (
              <DocumentRow key={document.id} loanId={loan.id} document={document} />
            ))}
          </ul>
        )}
      </div>
    </TitledBlock>
  )
}

function DocumentRow({ loanId, document }: { loanId: LoanId; document: LoanDocumentRef }) {
  const { deleting, remove } = useDeleteItem(
    () => deleteLoanDocumentAction(loanId, document.id),
    "Document supprimé",
  )

  return (
    <ItemLine
      leading={<FileText aria-hidden className="size-4 text-muted-foreground" />}
      actions={
        <RowActions
          subject={document.fileName}
          confirmMessage="Supprimer ce document ?"
          deleting={deleting}
          onDelete={remove}
        />
      }
    >
      <a
        href={buildGuardedAssetUrl(document.fileKey)}
        target="_blank"
        rel="noopener noreferrer"
        className="break-all underline-offset-4 hover:underline"
      >
        {document.fileName}
      </a>
    </ItemLine>
  )
}
