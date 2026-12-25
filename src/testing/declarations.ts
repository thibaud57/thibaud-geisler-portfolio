import { isoDayToDate } from "@/lib/date-time"
import { saveVatDeclaration } from "@/server/comptabilite/declarations"
import { JANUARY_RETURN } from "@/testing/comptabilite"

// À part de `prisma.ts` et `comptabilite.ts` : importer le domaine d'écriture charge R2 et le logger.
export const declareJanuary = (now: Date, declaredOn: Date | null = isoDayToDate("2027-02-15")) =>
  saveVatDeclaration("CA3_MENSUELLE", JANUARY_RETURN.periodStart, { declaredOn }, null, { now })
