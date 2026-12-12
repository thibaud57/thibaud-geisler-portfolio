import { describe, expect, it } from "vitest"
import { z } from "zod"

import { CRM_ENTITY_NAMES } from "@/server/mcp/crm/registry"
import { setupMcpSession, textOf } from "@/testing/mcp"

const { client, call } = setupMcpSession("crm")

const entityEnumSchema = z.looseObject({
  properties: z.looseObject({ entity: z.looseObject({ enum: z.array(z.string()) }) }),
})
const branchesSchema = z.looseObject({ anyOf: z.array(z.looseObject({ title: z.string() })) })

describe("tools/list", () => {
  it("lists the generic tools and the logo tool with their hints", async () => {
    const { tools } = await client().listTools()

    const hints = Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations]))
    expect(Object.keys(hints).sort()).toEqual([
      "crm_create",
      "crm_delete",
      "crm_fetch",
      "crm_fetch_company_logo",
      "crm_query",
      "crm_search",
      "crm_update",
      "crm_upload",
    ])
    expect(hints["crm_delete"]?.destructiveHint).toBe(true)
    expect(hints["crm_upload"]?.destructiveHint).toBe(true)
    expect(hints["crm_search"]?.readOnlyHint).toBe(true)
    expect(hints["crm_fetch"]).toMatchObject({ readOnlyHint: true, idempotentHint: true })
    expect(hints["crm_query"]?.readOnlyHint).toBe(true)
    expect(hints["crm_update"]?.idempotentHint).toBe(true)
    expect(hints["crm_fetch_company_logo"]?.readOnlyHint).not.toBe(true)
    expect(hints["crm_fetch_company_logo"]?.idempotentHint).toBe(true)
  })

  it.each(["crm_fetch", "crm_query", "crm_create", "crm_update"])(
    "gives %s a flat input schema whose entity lists every entity",
    async (name) => {
      const { tools } = await client().listTools()

      const inputSchema = tools.find((tool) => tool.name === name)?.inputSchema
      expect(inputSchema).not.toHaveProperty("oneOf")
      expect(inputSchema).not.toHaveProperty("anyOf")
      expect(entityEnumSchema.parse(inputSchema).properties.entity.enum).toEqual(CRM_ENTITY_NAMES)
    },
  )

  it.each([
    { name: "crm_query", part: "filters" },
    { name: "crm_create", part: "data" },
    { name: "crm_update", part: "fields" },
  ])("describes the $part of $name with one branch per entity", async ({ name, part }) => {
    const { tools } = await client().listTools()

    const properties = entityEnumSchema.parse(
      tools.find((tool) => tool.name === name)?.inputSchema,
    ).properties
    expect(branchesSchema.parse(properties[part]).anyOf.map(({ title }) => title)).toEqual(
      CRM_ENTITY_NAMES,
    )
  })

  // Contrat vu par l'agent : un écart de ce fichier est un changement visible, à relire avant de le valider.
  it("keeps the tool list the agent sees", async () => {
    const { tools } = await client().listTools()

    const contract = tools.map(({ name, title, description, inputSchema, annotations }) => ({
      name,
      title,
      description,
      inputSchema,
      annotations,
    }))
    await expect(JSON.stringify(contract, null, 2) + "\n").toMatchFileSnapshot(
      "./tools-list.snapshot.json",
    )
  })

  it("names every entity in the server instructions", () => {
    const instructions = client().getInstructions() ?? ""

    expect(CRM_ENTITY_NAMES.filter((entity) => !instructions.includes(entity))).toEqual([])
  })

  it("announces crm_delete in the server instructions", () => {
    const instructions = client().getInstructions() ?? ""

    expect(instructions).toContain("crm_delete")
  })

  it("announces crm_upload in the server instructions", () => {
    const instructions = client().getInstructions() ?? ""

    expect(instructions).toContain("crm_upload")
  })
})

describe("crm_search", () => {
  it.each(["", "   "])("rejects the blank search query %j", async (query) => {
    const result = await call("crm_search", { query })

    expect(result.isError).toBe(true)
  })

  it("refuses an unknown entity filter", async () => {
    const result = await call("crm_search", { query: "acme", entities: ["spaceship"] })

    expect(result.isError).toBe(true)
  })
})

describe("crm_query", () => {
  it.each([{ limit: 0 }, { limit: 500 }, { limit: -1 }, { offset: -1 }])(
    "bounds limit and offset in crm_query (%j)",
    async (bounds) => {
      const result = await call("crm_query", { entity: "company", ...bounds })

      expect(result.isError).toBe(true)
    },
  )
})

// Chaque filtre de dates du registre s'ajoute ici : un intervalle inversé doit être refusé partout.
const RANGE_FILTERS = [
  {
    name: "interview.scheduledAt",
    entity: "interview",
    field: "scheduledAt",
    earlier: "2026-11-20T10:00:00+01:00",
    later: "2026-11-21T10:00:00+01:00",
  },
  {
    name: "prospecting-action.occurredAt",
    entity: "prospecting-action",
    field: "occurredAt",
    earlier: "2026-11-20",
    later: "2026-11-21",
  },
  {
    name: "signal.occurredOn",
    entity: "signal",
    field: "occurredOn",
    earlier: "2026-11-20",
    later: "2026-11-21",
  },
  {
    name: "weekly-review.closingFriday",
    entity: "weekly-review",
    field: "closingFriday",
    earlier: "2026-11-20",
    later: "2026-11-27",
  },
] as const

describe("date range filters in crm_query", () => {
  it.each(RANGE_FILTERS)(
    "rejects an inverted $name range in crm_query",
    async ({ entity, field, earlier, later }) => {
      const result = await call("crm_query", {
        entity,
        filters: { [field]: { from: later, to: earlier } },
      })

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("from must not be after to")
    },
  )
})
