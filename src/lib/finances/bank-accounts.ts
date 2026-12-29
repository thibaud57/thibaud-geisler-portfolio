import { Briefcase, Lock, User } from "lucide-react"

import type { BankAccountKind } from "@/generated/prisma/client"
import type { IconComponent } from "@/lib/icons"
import { typedSignedEuroCents } from "@/lib/schemas/fields"

export const BANK_ACCOUNT_KINDS = [
  "PRO",
  "PERSO",
  "PROVISION",
] as const satisfies readonly BankAccountKind[]

export const BANK_ACCOUNT_KIND_LABELS: Record<BankAccountKind, string> = {
  PRO: "Pro",
  PERSO: "Perso",
  PROVISION: "Provision",
}

export const BANK_ACCOUNT_KIND_ICONS: Record<BankAccountKind, IconComponent> = {
  PRO: Briefcase,
  PERSO: User,
  PROVISION: Lock,
}

export const BANK_ACCOUNT_FIELD_LABELS = {
  // En-tête de la première colonne, qui nomme la fiche entière.
  account: "Compte",
  name: "Nom",
  company: "Banque",
  kind: "Type",
  balance: "Solde",
  balanceOn: "Relevé le",
  notes: "Notes",
} as const

// La date d'un relevé en cours de saisie : un solde changé est relevé aujourd'hui, le solde enregistré remis retrouve la sienne, un jour choisi prime.
export function statementDay({
  stored,
  typedBalance,
  chosenOn,
  today,
}: {
  // null : création.
  readonly stored: { readonly balanceCents: number; readonly balanceOn: Date } | null
  readonly typedBalance: string
  readonly chosenOn: Date | null
  readonly today: Date
}): Date {
  if (chosenOn !== null) return chosenOn
  if (stored === null) return today
  return typedSignedEuroCents(typedBalance) === stored.balanceCents ? stored.balanceOn : today
}
