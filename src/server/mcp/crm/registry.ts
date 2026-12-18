import "server-only"

import { entityTable } from "@/server/mcp/entity-definition"

import { companyEntity } from "./entities/company"
import { contactEntity } from "./entities/contact"
import { engagementJournalEntity } from "./entities/engagement-journal"
import { engagementNoteEntity } from "./entities/engagement-note"
import { interviewEntity } from "./entities/interview"
import { leadEntity } from "./entities/lead"
import { opportunityEntity } from "./entities/opportunity"
import { prospectingActionEntity } from "./entities/prospecting-action"
import { signalEntity } from "./entities/signal"
import { sourcingCandidateEntity } from "./entities/sourcing-candidate"
import { weeklyReviewEntity } from "./entities/weekly-review"

export const CRM_ENTITY_BY_NAME = entityTable({
  company: companyEntity,
  lead: leadEntity,
  contact: contactEntity,
  opportunity: opportunityEntity,
  "engagement-journal": engagementJournalEntity,
  "engagement-note": engagementNoteEntity,
  interview: interviewEntity,
  "prospecting-action": prospectingActionEntity,
  signal: signalEntity,
  "weekly-review": weeklyReviewEntity,
  "sourcing-candidate": sourcingCandidateEntity,
})

export type CrmEntity = keyof typeof CRM_ENTITY_BY_NAME

export const CRM_ENTITIES = Object.values(CRM_ENTITY_BY_NAME)

export const CRM_ENTITY_NAMES = CRM_ENTITIES.map((entry) => entry.entity)
