"use client"

import { ExternalLink, FileStack } from "lucide-react"

import { RelatedLinksList } from "@/components/features/admin/detail/RelatedLinksList"
import { ContractDocumentFormDialog } from "@/components/features/admin/missions/ContractDocumentFormDialog"
import { DeleteContractDocumentDialog } from "@/components/features/admin/missions/DeleteContractDocumentDialog"
import { EmptyState } from "@/components/features/admin/table/EmptyState"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { PHONE_COMPACT_BUTTONS } from "@/components/layout/admin/AdminPageShell"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { RelatedLink } from "@/lib/admin/related-links"
import { buildGuardedAssetUrl } from "@/lib/assets"
import { toLinkMarker } from "@/lib/crm/link-marker"
import { formatDateOnly } from "@/lib/date-time"
import { CONTRACT_DOCUMENT_KIND_ICONS } from "@/lib/missions/contract-documents"
import { contractDocumentLabel, sortMissionDocuments } from "@/lib/missions/mission-view"
import type { CompanyOption } from "@/server/queries/companies"
import type { ClientMissionDocument, ClientMissionPhase } from "@/server/queries/missions"

interface Props {
  documents: readonly ClientMissionDocument[]
  phases: readonly ClientMissionPhase[]
  companies: readonly CompanyOption[]
}

function documentRow(
  document: ClientMissionDocument,
  phases: readonly ClientMissionPhase[],
  companies: readonly CompanyOption[],
): RelatedLink {
  const pointingPhases = phases.filter((phase) => phase.document?.id === document.id)
  const meta = [
    document.companyName,
    document.signedAt ? `signée le ${formatDateOnly(document.signedAt)}` : "à signer",
    ...(pointingPhases.length > 0 ? [pointingPhases.map((phase) => phase.label).join(", ")] : []),
  ].join(" · ")

  return {
    id: document.id,
    label: contractDocumentLabel(document),
    meta,
    marker: toLinkMarker(CONTRACT_DOCUMENT_KIND_ICONS[document.kind]),
    actions: (
      <>
        {document.fileKey ? (
          <RowActionButton asChild>
            <a
              href={buildGuardedAssetUrl(document.fileKey)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Ouvrir ${document.fileName ?? document.fileKey}`}
            >
              <ExternalLink aria-hidden className="size-4" />
            </a>
          </RowActionButton>
        ) : null}
        <ContractDocumentFormDialog document={document} companies={companies} />
        <DeleteContractDocumentDialog document={document} />
      </>
    ),
  }
}

export function ContractDocumentsCard({ documents, phases, companies }: Props) {
  const links = sortMissionDocuments(documents).map((document) =>
    documentRow(document, phases, companies),
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pièces contractuelles</CardTitle>
        <CardDescription>
          {
            "Contrat-cadre, bons de commande et avenants de la mission, rattachés à l'entreprise qui les a signés."
          }
        </CardDescription>
        <CardAction className={PHONE_COMPACT_BUTTONS}>
          <ContractDocumentFormDialog document={null} companies={companies} />
        </CardAction>
      </CardHeader>
      <CardContent>
        {links.length === 0 ? (
          <EmptyState
            icon={FileStack}
            title="Aucune pièce"
            description="Aucune pièce contractuelle. Déposez-en une via le bouton ci-dessus."
            bordered={false}
          />
        ) : (
          <RelatedLinksList links={links} />
        )}
      </CardContent>
    </Card>
  )
}
