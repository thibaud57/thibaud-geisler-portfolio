import "server-only"

import { entityTable } from "@/server/mcp/entity-definition"

import { activityReportEntity } from "./entities/activity-report"
import { missionEntity } from "./entities/mission"
import { phaseEntity } from "./entities/phase"
import { workstreamEntity } from "./entities/workstream"
import { workstreamDeliverableEntity } from "./entities/workstream-deliverable"
import { workstreamNoteEntity } from "./entities/workstream-note"
import { workstreamOpenPointEntity } from "./entities/workstream-open-point"
import { workstreamTaskEntity } from "./entities/workstream-task"

export const MISSIONS_ENTITY_BY_NAME = entityTable({
  mission: missionEntity,
  phase: phaseEntity,
  "activity-report": activityReportEntity,
  workstream: workstreamEntity,
  "workstream-task": workstreamTaskEntity,
  "workstream-deliverable": workstreamDeliverableEntity,
  "workstream-open-point": workstreamOpenPointEntity,
  "workstream-note": workstreamNoteEntity,
})

export type MissionsEntity = keyof typeof MISSIONS_ENTITY_BY_NAME

export const MISSIONS_ENTITIES = Object.values(MISSIONS_ENTITY_BY_NAME)

export const MISSIONS_ENTITY_NAMES = MISSIONS_ENTITIES.map((entry) => entry.entity)
