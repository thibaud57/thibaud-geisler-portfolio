import { beforeEach, describe, expect, it } from "vitest"

import { companyIdSchema, companyToolIdSchema } from "@/lib/ids"
import {
  prisma,
  resetDatabase,
  seedAcceptedOpportunity,
  seedActivityReport,
  seedActivityReportDocument,
  seedCompany,
  seedCompanyId,
  seedCompanyTool,
  seedMissionPhase,
} from "@/testing/prisma"
import { MISSION_TEST_TABLES } from "@/testing/test-tables"

import { setCompanyTools } from "./company-tools"

const storedTools = (companyId: string) =>
  prisma.companyTool.findMany({ where: { companyId }, orderBy: { position: "asc" } })

beforeEach(() => resetDatabase(MISSION_TEST_TABLES))

describe("setCompanyTools", () => {
  it("creates the tools in list order", async () => {
    const companyId = await seedCompanyId()

    const result = await setCompanyTools(companyId, {
      tools: [
        { name: "Timesheet", kind: "TEMPS" },
        { name: "Jira", kind: "AUTRE" },
      ],
    })

    expect(result).toEqual({ ok: true, value: true })
    expect(await storedTools(companyId)).toMatchObject([
      { name: "Timesheet", position: 0 },
      { name: "Jira", position: 1 },
    ])
  })

  it("renames a tool and keeps its id", async () => {
    const companyId = await seedCompanyId()
    const toolId = await seedCompanyTool(companyId, "Timesheet", 0)

    await setCompanyTools(companyId, { tools: [{ id: toolId, name: "Kimai", kind: "AUTRE" }] })

    expect(await storedTools(companyId)).toMatchObject([{ id: toolId, name: "Kimai", position: 0 }])
  })

  it("writes the kind of a created and an updated tool", async () => {
    const companyId = await seedCompanyId()
    await setCompanyTools(companyId, {
      tools: [{ name: "Calendrier d'équipe", kind: "PRESENCE" }],
    })
    const [created] = await storedTools(companyId)

    await setCompanyTools(companyId, {
      tools: [
        { id: companyToolIdSchema.parse(created?.id), name: "Calendrier d'équipe", kind: "TEMPS" },
      ],
    })

    expect(created).toMatchObject({ kind: "PRESENCE" })
    expect(await storedTools(companyId)).toMatchObject([
      { id: created?.id, name: "Calendrier d'équipe", position: 0, kind: "TEMPS" },
    ])
  })

  it("swaps the names of two tools", async () => {
    const companyId = await seedCompanyId()
    const timesheet = await seedCompanyTool(companyId, "Timesheet", 0)
    const jira = await seedCompanyTool(companyId, "Jira", 1)

    const result = await setCompanyTools(companyId, {
      tools: [
        { id: timesheet, name: "Jira", kind: "AUTRE" },
        { id: jira, name: "Timesheet", kind: "AUTRE" },
      ],
    })

    expect(result).toEqual({ ok: true, value: true })
    expect(await storedTools(companyId)).toMatchObject([
      { id: timesheet, name: "Jira" },
      { id: jira, name: "Timesheet" },
    ])
  })

  it("removes a tool and keeps deposited documents with their tool name", async () => {
    const companyId = await seedCompanyId()
    const toolId = await seedCompanyTool(companyId, "Timesheet", 0)
    const opportunityId = await seedAcceptedOpportunity()
    const phaseId = await seedMissionPhase(opportunityId, companyId)
    const reportId = await seedActivityReport(opportunityId, phaseId)
    const documentId = await seedActivityReportDocument(reportId, toolId)

    await setCompanyTools(companyId, { tools: [] })

    expect(await storedTools(companyId)).toEqual([])
    expect(
      await prisma.activityReportDocument.findUniqueOrThrow({ where: { id: documentId } }),
    ).toMatchObject({ toolId: null, toolName: "Timesheet" })
  })

  it("refuses a tool of another company", async () => {
    const companyId = await seedCompanyId()
    const other = await seedCompany({ slug: "globex", name: "Globex" })
    const foreignTool = await seedCompanyTool(other.id, "Jira", 0)

    const result = await setCompanyTools(companyId, {
      tools: [{ id: foreignTool, name: "Jira", kind: "AUTRE" }],
    })

    expect(result).toEqual({ ok: false, error: { code: "tool_not_found" } })
    expect(await storedTools(other.id)).toHaveLength(1)
  })

  it("refuses an unknown company", async () => {
    const missing = companyIdSchema.parse("0198a000-0000-7000-8000-000000000000")

    const result = await setCompanyTools(missing, { tools: [{ name: "Jira", kind: "AUTRE" }] })

    expect(result).toEqual({ ok: false, error: { code: "company_not_found" } })
  })
})
