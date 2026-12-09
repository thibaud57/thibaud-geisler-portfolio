import { createHash } from "node:crypto"

// Le segment `_test_` et le suffixe (`template` ou numéro de worker) font le motif complet que la garde exige.
const TEST_DATABASE_PATTERN = /_test_[0-9a-f]{8}_(?:template|\d+)$/
const POSTGRES_IDENTIFIER_MAX_BYTES = 63

export interface TestDatabase {
  readonly name: string
  readonly url: string
}

export interface TestDatabases {
  readonly adminUrl: string
  // Préfixe commun du checkout : sert à balayer les bases laissées par une session interrompue.
  readonly prefix: string
  readonly template: TestDatabase
  readonly workers: readonly TestDatabase[]
}

// Le garde-fou qui tient quand la config se trompe : tout DROP ou TRUNCATE passe par lui.
export function assertTestDatabase(name: string): void {
  if (!TEST_DATABASE_PATTERN.test(name)) {
    throw new Error(
      `Base "${name}" refusée : seule une base nommée <base>_test_<hash>_<template|n> est touchée`,
    )
  }
}

// Une base par checkout : deux worktrees ou deux sessions sur le même serveur ne se suppriment pas leurs bases.
// `adminUrl` vise la base de maintenance du même serveur : on ne supprime pas la base à laquelle on est connecté.
export function deriveTestDatabases(
  devUrl: string,
  checkoutPath: string,
  workerCount: number,
): TestDatabases {
  const url = new URL(devUrl)
  const devName = decodeURIComponent(url.pathname.slice(1))
  if (devName === "") throw new Error("DATABASE_URL ne nomme aucune base")

  const hash = createHash("sha256").update(checkoutPath).digest("hex").slice(0, 8)
  const prefix = `${devName}_test_${hash}_`
  const withDatabase = (database: string) => {
    if (Buffer.byteLength(database) > POSTGRES_IDENTIFIER_MAX_BYTES) {
      // PostgreSQL tronquerait le nom en silence et la garde ne reconnaîtrait plus le motif.
      throw new Error(
        `Base "${database}" trop longue : ${POSTGRES_IDENTIFIER_MAX_BYTES} octets au plus`,
      )
    }
    const copy = new URL(url)
    copy.pathname = `/${encodeURIComponent(database)}`
    return copy.toString()
  }
  const database = (suffix: string): TestDatabase => ({
    name: `${prefix}${suffix}`,
    url: withDatabase(`${prefix}${suffix}`),
  })

  return {
    adminUrl: withDatabase("postgres"),
    prefix,
    template: database("template"),
    workers: Array.from({ length: workerCount }, (_, index) => database(String(index + 1))),
  }
}
