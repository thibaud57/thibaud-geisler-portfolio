import "server-only"
import { z } from "zod"

import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { opportunityIdSchema } from "@/lib/ids"
import { viaLabel } from "@/lib/missions/mission-view"
import { missionClientOf } from "@/lib/missions/missions"
import { defineEntity, joinHint } from "@/server/mcp/entity-definition"
import { withMonth } from "@/server/mcp/crm/day-fields"
import { pageQueryShape } from "@/server/mcp/query-page"
import { toolError } from "@/server/mcp/results"
import {
  findMissionForAdmin,
  findMissionRowsForAdmin,
  type MissionRow,
} from "@/server/queries/missions"
import { findMissionWorkstreamsForAdmin } from "@/server/queries/workstreams"

import { pageOf } from "@/server/mcp/paging"
import { phaseView, reportSummaryView } from "../views"

const entityField = z
  .literal("mission")
  .describe('Type of mission follow-up record: always "mission" here.')

const READ_ONLY_MESSAGE =
  "A mission is an accepted opportunity: it is read-only here. Change its title, rate, dates, client or status with crm_update on the opportunity (the mission id is the opportunity id), then call missions_fetch again."

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      ongoing: z
        .boolean()
        .optional()
        .describe(
          "true: only the missions running today. false: only the finished or not started.",
        ),
    })
    .optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: z.looseObject({}) })

const updateSchema = z.strictObject({
  entity: entityField,
  id: z.string().trim().min(1),
  fields: z.looseObject({}).optional(),
})

const rowView = (row: MissionRow) =>
  withMonth({
    id: row.id,
    title: row.title,
    client: row.client,
    intermediary: row.intermediary,
    startMonth: row.startMonth,
    durationMonths: row.durationMonths,
    ongoing: row.ongoing,
  })

export const missionEntity = defineEntity({
  entity: "mission",
  docs: {
    search:
      'A mission is labeled by its title, hint "client · via intermediary" (found by the name of its client, its intermediary or its title).',
    fetch:
      "For a mission: client, intermediary, period, ongoing flag, its phases (dates, rate, sold and consumed days, contracting company, contract document), its workstreams (title, status, priority, task progress) and its reports reduced to month, phase, worked days, sending day, invoice and toInvoice. The id of a mission is the id of its accepted opportunity.",
    queryRow:
      "for a mission id, title, client, intermediary, start month, duration and ongoing flag (filter ongoing)",
    querySort: "A mission is listed by the name of its client.",
    create: "A mission is never created here: it is an accepted opportunity, set with crm_update.",
    update: "A mission is read-only here: change its opportunity with crm_update.",
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const rows = await findMissionRowsForAdmin(new Date())
    return rows
      .filter((row) => matchesSearch(needle, row.title, row.client?.name, row.intermediary?.name))
      .map((row) => ({
        entity: "mission" as const,
        id: row.id,
        label: row.title,
        hint: joinHint(
          missionClientOf(row)?.name,
          viaLabel({ client: row.client, intermediary: row.intermediary }),
        ),
      }))
  },
  async fetch(id) {
    const missionId = opportunityIdSchema.parse(id)
    const [mission, workstreams] = await Promise.all([
      findMissionForAdmin(missionId, new Date()),
      findMissionWorkstreamsForAdmin(missionId),
    ])
    if (!mission) return null

    return withMonth({
      id: mission.id,
      title: mission.title,
      role: mission.role,
      workMode: mission.workMode,
      daysPerWeek: mission.daysPerWeek,
      onSiteDays: mission.onSiteDays,
      dailyRate: mission.dailyRate,
      startMonth: mission.startMonth,
      durationMonths: mission.durationMonths,
      ongoing: mission.ongoing,
      client: mission.client && { id: mission.client.id, name: mission.client.name },
      intermediary: mission.intermediary && {
        id: mission.intermediary.id,
        name: mission.intermediary.name,
      },
      phases: mission.phases.map(phaseView),
      workstreams: workstreams.map(
        ({ id: workstreamId, title, status, priority, taskProgress }) => ({
          id: workstreamId,
          title,
          status,
          priority,
          taskProgress,
        }),
      ),
      reports: mission.activityReports.map(reportSummaryView),
    })
  },
  async labelOf(id) {
    const mission = await findMissionForAdmin(opportunityIdSchema.parse(id), new Date())
    return mission && { label: mission.title }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const rows = (await findMissionRowsForAdmin(new Date())).filter(
      (row) => filters?.ongoing === undefined || row.ongoing === filters.ongoing,
    )
    return pageOf(rows, { order, limit, offset }, rowView)
  },
  createSchema,
  create: () => Promise.resolve(toolError(READ_ONLY_MESSAGE)),
  updateSchema,
  update: () => Promise.resolve(toolError(READ_ONLY_MESSAGE)),
})
