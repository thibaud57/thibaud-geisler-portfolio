import type { Route } from "next"

import { detailHref } from "@/lib/admin/detail-links"
import {
  ADMIN_COMPANIES_PATH,
  ADMIN_DEV_CARDS_PATH,
  ADMIN_LEADS_PATH,
  devProjectPagePath,
  engagementNotePath,
  engagementPagePath,
} from "@/lib/admin/routes"
import { accountingRecordHref, isAccountingEntity } from "@/lib/comptabilite/record-links"
import { financeRecordHref, isFinanceEntity } from "@/lib/finances/record-links"
import { devProjectIdSchema, engagementNoteIdSchema, opportunityIdSchema } from "@/lib/ids"
import { isMissionEntity, missionRecordPath } from "@/lib/missions/record-links"

/** Page d'une fiche écrite ou lue par un agent, `null` pour un type sans page. */
export function recordHref(entity: string, id: string): Route | null {
  if (isMissionEntity(entity)) return missionRecordPath(entity, id)
  if (isAccountingEntity(entity)) return accountingRecordHref(entity, id)
  if (isFinanceEntity(entity)) return financeRecordHref(entity, id)
  switch (entity) {
    case "company":
      return detailHref(ADMIN_COMPANIES_PATH, id)
    case "lead":
      return detailHref(ADMIN_LEADS_PATH, id)
    // L'identifiant d'un journal est celui de son opportunité.
    case "engagement-journal": {
      const opportunityId = opportunityIdSchema.safeParse(id)
      return opportunityId.success ? engagementPagePath(opportunityId.data) : null
    }
    // Une note n'a pas de page : la route redirige vers la fiche de son engagement.
    case "engagement-note": {
      const noteId = engagementNoteIdSchema.safeParse(id)
      return noteId.success ? engagementNotePath(noteId.data) : null
    }
    case "dev-card":
      return detailHref(ADMIN_DEV_CARDS_PATH, id)
    case "dev-project": {
      const projectId = devProjectIdSchema.safeParse(id)
      return projectId.success ? devProjectPagePath(projectId.data) : null
    }
    default:
      return null
  }
}
