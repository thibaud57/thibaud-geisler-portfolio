import "server-only"

import { isPrismaError, violatedConstraint } from "@/lib/server-utils"

// L'entreprise liée a disparu entre sa saisie et l'écriture.
export function isCompanyGone(err: unknown): boolean {
  return isPrismaError(err, "P2003") && (violatedConstraint(err)?.includes("companyId") ?? false)
}
