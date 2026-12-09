import { describe, expect, it } from "vitest"

import { assertTestDatabase, deriveTestDatabases } from "./test-database"

const DEV_URL = "postgresql://jane:secret@db.example:5432/app_dev?sslmode=disable"

describe("deriveTestDatabases", () => {
  it("names a template and one database per worker after the dev database and the checkout", () => {
    const databases = deriveTestDatabases(DEV_URL, "/work/checkout-a", 2)

    expect(databases.template.name).toMatch(/^app_dev_test_[0-9a-f]{8}_template$/)
    expect(databases.workers.map(({ name }) => name)).toEqual([
      `${databases.prefix}1`,
      `${databases.prefix}2`,
    ])
  })

  it("keeps the server, credentials and options in every URL", () => {
    const databases = deriveTestDatabases(DEV_URL, "/work/checkout-a", 1)

    expect(databases.workers[0]?.url).toBe(
      `postgresql://jane:secret@db.example:5432/${databases.prefix}1?sslmode=disable`,
    )
    expect(databases.adminUrl).toBe(
      "postgresql://jane:secret@db.example:5432/postgres?sslmode=disable",
    )
  })

  it("gives two checkouts distinct databases", () => {
    const first = deriveTestDatabases(DEV_URL, "/work/checkout-a", 1)

    const second = deriveTestDatabases(DEV_URL, "/work/checkout-b", 1)

    expect(second.template.name).not.toBe(first.template.name)
  })

  it("rejects a URL that names no database", () => {
    expect(() =>
      deriveTestDatabases("postgresql://jane:secret@db.example:5432", "/work/a", 1),
    ).toThrow("DATABASE_URL ne nomme aucune base")
  })

  it("rejects a name PostgreSQL would truncate", () => {
    const longDevUrl = `postgresql://jane:secret@db.example:5432/${"a".repeat(45)}`

    expect(() => deriveTestDatabases(longDevUrl, "/work/a", 1)).toThrow("trop longue")
  })
})

describe("assertTestDatabase", () => {
  it.each([
    "app_dev_test_0a1b2c3d_template",
    "app_dev_test_0a1b2c3d_1",
    "app_dev_test_0a1b2c3d_12",
  ])("accepts %s", (name) => {
    expect(() => {
      assertTestDatabase(name)
    }).not.toThrow()
  })

  it.each([
    "app_dev",
    "app_dev_test",
    "app_test_dev",
    "postgres",
    "app_dev_test_template",
    "app_dev_test_0a1b2c3d",
    "app_dev_test_0a1b2c3d_1_old",
    "app_dev_test_ZZZZZZZZ_1",
  ])("refuses %s", (name) => {
    expect(() => {
      assertTestDatabase(name)
    }).toThrow("refusée")
  })
})
