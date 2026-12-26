import { describe, expect, it } from "vitest"

import { devProjectInputSchema, siteUrlSchema } from "./dev-project"
import { NONE_VALUE } from "./none-value"

const devProject = (overrides: Record<string, unknown> = {}) => ({
  name: "Agent de veille",
  description: "Veille automatisée pour Acme",
  status: "CONCEPTION",
  repo: "acme/agent-veille",
  publicProjectIds: [],
  details: "",
  siteUrl: "",
  ...overrides,
})

describe("devProjectInputSchema", () => {
  it.each([
    {
      said: "refuses the same public project twice",
      overrides: { publicProjectIds: ["project-1", "project-1"] },
      field: "publicProjectIds",
    },
    {
      said: "refuses a local site address under the site field",
      overrides: { siteUrl: "http://localhost:3000" },
      field: "siteUrl",
    },
  ])("$said", ({ overrides, field }) => {
    const result = devProjectInputSchema.safeParse(devProject(overrides))

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]])
  })

  it("reads no repository from the none option", () => {
    const result = devProjectInputSchema.parse(devProject({ repo: NONE_VALUE }))

    expect(result.repo).toBeNull()
  })
})

// La borne porte sur l'adresse entière, chemin compris.
const addressOfLength = (length: number) => "https://veille.example.com/".padEnd(length, "a")

describe("siteUrlSchema", () => {
  it.each([
    "https://veille.example.com",
    "https://veille.example.com/fr",
    "https://veille.example.com/fr/a-b_c.d~e/",
    "https://xn--veille-exemple.example.com",
    "https://veille.example.xn--p1ai",
    addressOfLength(200),
  ])("accepts the public address %s", (address) => {
    expect(siteUrlSchema.parse(address)).toBe(address)
  })

  it("reads no site from an empty field", () => {
    expect(siteUrlSchema.parse("")).toBeNull()
  })

  it.each([
    "http://veille.example.com",
    "http://localhost:3000",
    "https://localhost",
    "https://veille",
    "https://10.0.0.1",
    "https://127.0.0.1",
    "https://169.254.169.254",
    "https://[::1]",
    "https://127.1",
    "https://0x7f.0.0.1",
    "https://veille.local",
    // agent-os ne lit le préfixe d'un label internationalisé qu'en minuscules
    "https://veille.example.XN--P1AI",
    "https://veille.internal",
    "https://veille.INTERNAL",
    "https://veille.lan",
    "https://veille.home.arpa",
    "https://veille.test",
    "https://veille.localhost",
    "https://localhost.",
    "https://veille.example.com.",
    "https://veille.example.com:8443",
    "https://jane@veille.example.com",
    "https://veille.example.com?page=1",
    "https://veille.example.com/fr#contact",
    "https://veille.exa\tmple.com",
    "https://veille.example.com\t",
    "https://veille.example.com\n",
    'https://veille.example.com/"fr',
    "https://veille.example.com/fr\nservices",
    " https://veille.example.com",
    addressOfLength(201),
  ])("refuses the address %j", (address) => {
    const result = siteUrlSchema.safeParse(address)

    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      "Adresse publique attendue, par exemple https://veille.example.com",
    ])
  })
})
