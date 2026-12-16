import { beforeEach, describe, expect, it } from "vitest"

import { companyIdSchema } from "@/lib/ids"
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
      tools: [{ name: "Timesheet" }, { name: "Jira" }],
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

    await setCompanyTools(companyId, { tools: [{ id: toolId, name: "Kimai" }] })

    expect(await storedTools(companyId)).toMatchObject([{ id: toolId, name: "Kimai", position: 0 }])
  })

  it("swaps the names of two tools", async () => {
    const companyId = await seedCompanyId()
    const timesheet = await seedCompanyTool(companyId, "Timesheet", 0)
    const jira = await seedCompanyTool(companyId, "Jira", 1)

    const result = await setCompanyTools(companyId, {
      tools: [
        { id: timesheet, name: "Jira" },
        { id: jira, name: "Timesheet" },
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

    const result = await setCompanyTools(companyId, { tools: [{ id: foreignTool, name: "Jira" }] })

    expect(result).toEqual({ ok: false, error: { code: "tool_not_found" } })
    expect(await storedTools(other.id)).toHaveLength(1)
  })

  it("refuses an unknown company", async () => {
    const missing = companyIdSchema.parse("0198a000-0000-7000-8000-000000000000")

    const result = await setCompanyTools(missing, { tools: [{ name: "Jira" }] })

    expect(result).toEqual({ ok: false, error: { code: "company_not_found" } })
  })
})
