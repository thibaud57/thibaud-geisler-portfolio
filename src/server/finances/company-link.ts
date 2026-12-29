import "server-only"

import { isPrismaError, violatedConstraint } from "@/lib/server-utils"
import { fail } from "@/server/result"

// L'entreprise liée a disparu entre sa saisie et l'écriture : l'échec de la base devient un refus.
export async function refusingGoneCompany<R>(
  write: () => Promise<R>,
): Promise<R | { ok: false; error: { code: "company_not_found" } }> {
  try {
    return await write()
  } catch (err) {
    if (isPrismaError(err, "P2003") && violatedConstraint(err)?.includes("companyId")) {
      return fail({ code: "company_not_found" })
    }
    throw err
  }
}
