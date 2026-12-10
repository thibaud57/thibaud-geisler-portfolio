import type { ContractDocumentKind } from "@/generated/prisma/client"
import { keysOf } from "@/lib/keys-of"

export const CONTRACT_DOCUMENT_KIND_LABELS: Record<ContractDocumentKind, string> = {
  CONTRAT_CADRE: "Contrat-cadre",
  CONTRAT: "Contrat",
  BON_DE_COMMANDE: "Bon de commande",
  AVENANT: "Avenant",
  FEUILLE_DE_MISSION: "Feuille de mission",
  ACCORD_CONFIDENTIALITE: "Accord de confidentialité",
}

// L'ordre des types que l'écran des pièces affiche.
export const CONTRACT_DOCUMENT_KINDS: ContractDocumentKind[] = keysOf(CONTRACT_DOCUMENT_KIND_LABELS)
