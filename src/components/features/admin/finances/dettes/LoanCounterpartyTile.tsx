import { Users } from "lucide-react"

import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { GlyphTile } from "@/components/features/admin/display/GlyphTile"
import type { AdminLoan } from "@/server/queries/finances"

// Visuel d'un prêt en tête de ligne : le logo de l'établissement, sinon le glyphe d'un proche.
export function LoanCounterpartyTile({ company }: Pick<AdminLoan, "company">) {
  return company ? (
    <CompanyLogoTile logoFilename={company.logoFilename} />
  ) : (
    <GlyphTile icon={Users} />
  )
}
