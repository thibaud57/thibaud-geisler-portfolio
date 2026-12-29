import { Users } from "lucide-react"

import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { GlyphTile } from "@/components/features/admin/display/GlyphTile"
import type { AdminLoan } from "@/server/queries/finances"

// Un proche n'a pas de fiche, donc pas de logo.
export function LoanCounterpartyTile({ company }: Pick<AdminLoan, "company">) {
  return company ? (
    <CompanyLogoTile logoFilename={company.logoFilename} />
  ) : (
    <GlyphTile icon={Users} />
  )
}
