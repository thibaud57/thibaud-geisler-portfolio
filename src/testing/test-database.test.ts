import { describe, expect, it } from "vitest"

import {
  assertRunDatabase,
  assertTestDatabase,
  checkoutRunDatabase,
  deriveTestDatabases,
  runDatabaseUrl,
  runPort,
  testDatabasePrefix,
  testDatabasesUnder,
} from "./test-database"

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

  it.each([
    {
      rejected: "a URL that names no database",
      url: "postgresql://jane:secret@db.example:5432",
      message: "DATABASE_URL ne nomme aucune base",
    },
    {
      rejected: "a name PostgreSQL would truncate",
      url: `postgresql://jane:secret@db.example:5432/${"a".repeat(45)}`,
      message: "trop longue",
    },
  ])("rejects $rejected", ({ url, message }) => {
    expect(() => deriveTestDatabases(url, "/work/a", 1)).toThrow(message)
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

describe("runDatabaseUrl", () => {
  it("names one database per checkout", () => {
    const first = runDatabaseUrl(DEV_URL, "/work/checkout-a")

    const second = runDatabaseUrl(DEV_URL, "/work/checkout-b")

    expect(first).toMatch(/\/app_dev_run_[0-9a-f]{8}\?sslmode=disable$/)
    expect(second).not.toBe(first)
    expect(runDatabaseUrl(DEV_URL, "/work/checkout-a")).toBe(first)
  })

  it("derives a database already derived only once", () => {
    const derived = runDatabaseUrl(DEV_URL, "/work/checkout-a")

    const again = runDatabaseUrl(derived, "/work/checkout-a")

    expect(again).toBe(derived)
  })

  it("keeps the credentials and options of the URL as they are", () => {
    const url = "postgresql://jane:p%40ss@db.example:5432/app_dev?sslmode=disable"

    const derived = runDatabaseUrl(url, "/work/checkout-a")

    expect(derived).toMatch(
      /^postgresql:\/\/jane:p%40ss@db\.example:5432\/app_dev_run_[0-9a-f]{8}\?sslmode=disable$/,
    )
  })

  it("refuses the database of another checkout", () => {
    const foreign = runDatabaseUrl(DEV_URL, "/work/checkout-b")

    expect(() => runDatabaseUrl(foreign, "/work/checkout-a")).toThrow("autre checkout")
  })

  it("rejects an unreadable URL without repeating it", () => {
    const unreadable = "postgresql://jane:secret@db.example:port/app_dev"

    expect(() => runDatabaseUrl(unreadable, "/work/checkout-a")).toThrow(
      /^DATABASE_URL (?!.*secret)/,
    )
  })
})

describe("checkoutRunDatabase", () => {
  const derived = runDatabaseUrl(DEV_URL, "/work/checkout-a")
  const isolated = { CHECKOUT_ISOLATION: "true", DATABASE_URL: derived } as const

  it("gives the database of the checkout and the maintenance URL of its server", () => {
    const database = checkoutRunDatabase(isolated, "/work/checkout-a")

    expect(database.name).toMatch(/^app_dev_run_[0-9a-f]{8}$/)
    expect(database.adminUrl).toBe(
      "postgresql://jane:secret@db.example:5432/postgres?sslmode=disable",
    )
  })

  it.each([undefined, "", "false"])("refuses outside isolation (%s)", (isolation) => {
    const env = { ...isolated, CHECKOUT_ISOLATION: isolation }

    expect(() => checkoutRunDatabase(env, "/work/checkout-a")).toThrow("hors CHECKOUT_ISOLATION")
  })

  it.each([
    {
      refused: "a database that is not derived",
      env: { ...isolated, DATABASE_URL: DEV_URL },
      checkout: "/work/checkout-a",
      message: "ne vise pas la base",
    },
    {
      refused: "the run database of another checkout",
      env: isolated,
      checkout: "/work/checkout-b",
      message: "autre checkout",
    },
  ])("refuses $refused", ({ env, checkout, message }) => {
    expect(() => checkoutRunDatabase(env, checkout)).toThrow(message)
  })
})

describe("assertRunDatabase", () => {
  it("accepts the database of a run", () => {
    expect(() => {
      assertRunDatabase("app_dev_run_0a1b2c3d")
    }).not.toThrow()
  })

  it.each(["app_dev", "app_dev_test_0a1b2c3d_1", "app", "app_dev_run_xyz"])(
    "refuses %s",
    (name) => {
      expect(() => {
        assertRunDatabase(name)
      }).toThrow("refusée")
    },
  )
})

describe("testDatabasesUnder", () => {
  it("lists the test databases that come from a run database", () => {
    const server = [
      "app_dev",
      "app_dev_run_0a1b2c3d",
      "app_dev_run_0a1b2c3d_test_0a1b2c3d_template",
      "app_dev_run_0a1b2c3d_test_0a1b2c3d_1",
      "app_dev_test_0a1b2c3d_1",
      "app_dev_run_ffffffff_test_ffffffff_1",
    ]

    const found = testDatabasesUnder(testDatabasePrefix("app_dev_run_0a1b2c3d"), server)

    expect(found).toEqual([
      "app_dev_run_0a1b2c3d_test_0a1b2c3d_template",
      "app_dev_run_0a1b2c3d_test_0a1b2c3d_1",
    ])
  })
})

describe("runPort", () => {
  it("gives each checkout a port between 3100 and 3599", () => {
    const checkouts = Array.from({ length: 50 }, (_, index) => `/work/checkout-${index}`)

    const ports = checkouts.map(runPort)

    expect(ports.every((port) => Number.isInteger(port) && port >= 3100 && port <= 3599)).toBe(true)
    expect(new Set(ports).size).toBeGreaterThan(1)
    expect(checkouts.map(runPort)).toEqual(ports)
  })
})
