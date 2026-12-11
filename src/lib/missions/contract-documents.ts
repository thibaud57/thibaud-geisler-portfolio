import { ClipboardList, FilePlus2, FileStack, FileText, Lock, Receipt } from "lucide-react"

import type { ContractDocumentKind } from "@/generated/prisma/client"
import type { IconComponent } from "@/lib/icons"
import { keysOf } from "@/lib/keys-of"

export const CONTRACT_DOCUMENT_KIND_LABELS: Record<ContractDocumentKind, string> = {
  CONTRAT_CADRE: "Contrat-cadre",
  CONTRAT: "Contrat",
  BON_DE_COMMANDE: "Bon de commande",
  AVENANT: "Avenant",
  FEUILLE_DE_MISSION: "Feuille de mission",
  ACCORD_CONFIDENTIALITE: "Accord de confidentialité",
}

export const CONTRACT_DOCUMENT_KIND_ICONS: Record<ContractDocumentKind, IconComponent | null> = {
  CONTRAT_CADRE: FileStack,
  CONTRAT: FileText,
  BON_DE_COMMANDE: Receipt,
  AVENANT: FilePlus2,
  FEUILLE_DE_MISSION: ClipboardList,
  ACCORD_CONFIDENTIALITE: Lock,
}

// L'ordre des types que l'écran des pièces affiche.
export const CONTRACT_DOCUMENT_KINDS: ContractDocumentKind[] = keysOf(CONTRACT_DOCUMENT_KIND_LABELS)

export const CONTRACT_DOCUMENT_FIELD_LABELS = {
  kind: "Type",
  reference: "Référence",
  signedAt: "Signé le",
  file: "Fichier",
} as const
