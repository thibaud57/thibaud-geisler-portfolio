import { createHash } from "node:crypto"
import type { Client } from "pg"

// Motif complet exigé par la garde : segment `_test_`, hash, puis `template` ou numéro de worker.
const TEST_DATABASE_PATTERN = /_test_[0-9a-f]{8}_(?:template|\d+)$/
const RUN_DATABASE_PATTERN = /_run_[0-9a-f]{8}$/
const POSTGRES_IDENTIFIER_MAX_BYTES = 63
// Aucun port de 3100 à 3599 n'est refusé par les navigateurs
const FIRST_RUN_PORT = 3100
const RUN_PORT_COUNT = 500

export interface TestDatabase {
  readonly name: string
  readonly url: string
}

export interface TestDatabases {
  readonly adminUrl: string
  // Balaie les bases laissées par le run précédent
  readonly prefix: string
  readonly template: TestDatabase
  readonly workers: readonly TestDatabase[]
}

// Le garde-fou qui tient quand la config se trompe : tout DROP ou TRUNCATE d'une base de test passe par lui.
export function assertTestDatabase(name: string): void {
  if (!TEST_DATABASE_PATTERN.test(name)) {
    throw new Error(
      `Base "${name}" refusée : seule une base nommée <base>_test_<hash>_<template|n> est touchée`,
    )
  }
}

const checkoutHash = (checkoutPath: string): string =>
  createHash("sha256").update(checkoutPath).digest("hex").slice(0, 8)

// `URL.parse` et non `new URL`, dont l'erreur reprend l'adresse, mot de passe compris
function parseDatabaseUrl(databaseUrl: string): { readonly url: URL; readonly name: string } {
  const url = URL.parse(databaseUrl)
  if (url === null) throw new Error("DATABASE_URL illisible")
  const name = decodeURIComponent(url.pathname.slice(1))
  if (name === "") throw new Error("DATABASE_URL ne nomme aucune base")
  return { url, name }
}

function withDatabase(url: URL, database: string): string {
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

// Préfixe des bases de test dérivées d'une base, tous checkouts confondus
export const testDatabasePrefix = (database: string): string => `${database}_test_`

// Une base par checkout : deux worktrees ou deux sessions sur le même serveur ne se suppriment pas leurs bases.
// `adminUrl` vise la base de maintenance du même serveur : on ne supprime pas la base à laquelle on est connecté.
export function deriveTestDatabases(
  devUrl: string,
  checkoutPath: string,
  workerCount: number,
): TestDatabases {
  const { url, name } = parseDatabaseUrl(devUrl)
  const prefix = `${testDatabasePrefix(name)}${checkoutHash(checkoutPath)}_`
  const database = (suffix: string): TestDatabase => ({
    name: `${prefix}${suffix}`,
    url: withDatabase(url, `${prefix}${suffix}`),
  })

  return {
    adminUrl: withDatabase(url, "postgres"),
    prefix,
    template: database("template"),
    workers: Array.from({ length: workerCount }, (_, index) => database(String(index + 1))),
  }
}

// La base d'un worktree, dérivée de celle de dev. Une recette qui en relance une autre la reçoit déjà dérivée
export function runDatabaseUrl(devUrl: string, checkoutPath: string): string {
  const { url, name } = parseDatabaseUrl(devUrl)
  const suffix = `_run_${checkoutHash(checkoutPath)}`
  if (name.endsWith(suffix)) return devUrl
  if (RUN_DATABASE_PATTERN.test(name)) {
    throw new Error(`Base "${name}" refusée : c'est celle d'un autre checkout`)
  }
  return withDatabase(url, `${name}${suffix}`)
}

type Environment = Readonly<Record<string, string | undefined>>

export function requiredDatabaseUrl(env: Environment): string {
  const url = env["DATABASE_URL"]
  if (!url) throw new Error("DATABASE_URL absente")
  return url
}

// Ce que `create`, `recreate` et `drop` ont le droit de toucher : sous isolation, la base de ce checkout telle que
// just l'a dérivée
export function checkoutRunDatabase(
  env: Environment,
  checkoutPath: string,
): { readonly name: string; readonly adminUrl: string } {
  if (env["CHECKOUT_ISOLATION"] !== "true") {
    throw new Error("Refusé hors CHECKOUT_ISOLATION=true : la base de dev n'est jamais touchée ici")
  }
  const databaseUrl = requiredDatabaseUrl(env)
  if (runDatabaseUrl(databaseUrl, checkoutPath) !== databaseUrl) {
    throw new Error("DATABASE_URL ne vise pas la base de ce checkout : passer par just")
  }
  const { url, name } = parseDatabaseUrl(databaseUrl)
  return { name, adminUrl: withDatabase(url, "postgres") }
}

export const runPort = (checkoutPath: string): number =>
  FIRST_RUN_PORT + (Number.parseInt(checkoutHash(checkoutPath), 16) % RUN_PORT_COUNT)

// La garde des bases de worktree : rien ne les crée ni ne les retire sans elle
export function assertRunDatabase(name: string): void {
  if (!RUN_DATABASE_PATTERN.test(name)) {
    throw new Error(`Base "${name}" refusée : seule une base nommée <base>_run_<hash> est touchée`)
  }
}

// `pg` chargé à l'usage : just calcule la base et le port d'un worktree avant l'installation de ses dépendances
export async function onServer(
  adminUrl: string,
  work: (admin: Client) => Promise<void>,
): Promise<void> {
  const pg = await import("pg")
  const admin = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 5_000 })
  await admin.connect()
  try {
    await work(admin)
  } finally {
    await admin.end()
  }
}

// Les bases de test rangées sous un préfixe, chacune repassée par la garde avant qu'aucune ne soit retirée
export function testDatabasesUnder(prefix: string, names: readonly string[]): readonly string[] {
  const found = names.filter((name) => name.startsWith(prefix))
  found.forEach((name) => {
    assertTestDatabase(name)
  })
  return found
}

const dropDatabase = async (admin: Client, name: string): Promise<void> => {
  await admin.query(`DROP DATABASE IF EXISTS ${admin.escapeIdentifier(name)} WITH (FORCE)`)
}

export async function dropTestDatabases(admin: Client, prefix: string): Promise<void> {
  const { rows } = await admin.query<{ datname: string }>("SELECT datname FROM pg_database")
  const names = rows.map(({ datname }) => datname)
  for (const name of testDatabasesUnder(prefix, names)) await dropDatabase(admin, name)
}

export async function dropRunDatabase(admin: Client, name: string): Promise<void> {
  assertRunDatabase(name)
  await dropDatabase(admin, name)
}

export async function createRunDatabase(admin: Client, name: string): Promise<void> {
  assertRunDatabase(name)
  const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [name])
  if (rowCount === 0) await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(name)}`)
}
