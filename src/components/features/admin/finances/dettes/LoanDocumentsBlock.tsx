"use client"

import { FileText, Upload } from "lucide-react"

import { ItemsBlock } from "@/components/features/admin/detail/ItemsBlock"
import { ItemLine, RowActions, useDeleteItem } from "@/components/features/admin/display/ItemRow"
import { Button } from "@/components/ui/button"
import { buildGuardedAssetUrl } from "@/lib/assets"
import type { LoanId } from "@/lib/ids"
import { countOf } from "@/lib/text"
import { RECORD_LINK_CLASS } from "@/lib/typography"
import { cn } from "@/lib/utils"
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
    <ItemsBlock
      title="Documents"
      meta={countOf(documents.length, "document")}
      action={
        <Button type="button" variant="outline" size="sm" onClick={onDeposit}>
          <Upload aria-hidden data-icon="inline-start" />
          Déposer
        </Button>
      }
      items={documents}
    >
      {(document) => <DocumentRow key={document.id} loanId={loan.id} document={document} />}
    </ItemsBlock>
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
        className={cn("break-all", RECORD_LINK_CLASS)}
      >
        {document.fileName}
      </a>
    </ItemLine>
  )
}
