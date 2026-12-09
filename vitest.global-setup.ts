import { execSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { parseEnv } from "node:util"

import { Client } from "pg"
import type { TestProject } from "vitest/node"

import { assertTestDatabase, deriveTestDatabases } from "@/testing/test-database"

declare module "vitest" {
  export interface ProvidedContext {
    // Une URL par worker, indexée par `VITEST_POOL_ID - 1`.
    testDatabaseUrls: string[]
  }
}

// Ni `.env.test` (`@next/env` le charge en mode test) ni `NODE_ENV` ne doivent décider de la base de départ :
// une variable déjà exportée (just, IDE) prime, sinon les fichiers lus par `next dev`.
function devDatabaseUrl(): string {
  const exported = process.env["DATABASE_URL"]
  if (exported) return exported

  for (const file of [".env.local", ".env"].filter((candidate) => existsSync(candidate))) {
    const url = parseEnv(readFileSync(file, "utf8"))["DATABASE_URL"]
    if (url) return url
  }
  throw new Error("DATABASE_URL introuvable : ni exportée, ni dans les fichiers d'env de dev")
}

// Le schéma est migré une fois dans un modèle, copié ensuite pour chaque worker : aucun écart possible
// entre le schéma des bases et les migrations, et le coût d'une migration ne se paie pas par worker.
// Pas de teardown : un DROP DATABASE force un checkpoint, 100 à 200 s par base mesurées sur un PostgreSQL
// durable. Les bases restent entre deux runs du même checkout, recréées au démarrage suivant.
export default async function setup(project: TestProject): Promise<void> {
  const databases = deriveTestDatabases(
    devDatabaseUrl(),
    process.cwd(),
    project.vitest.config.maxWorkers,
  )
  const admin = new Client({ connectionString: databases.adminUrl })
  await admin.connect()

  // `starts_with` plutôt que LIKE, où `_` est un joker. Balaye aussi les workers en trop d'un run précédent.
  const dropAll = async () => {
    const { rows } = await admin.query<{ datname: string }>(
      "SELECT datname FROM pg_database WHERE starts_with(datname, $1)",
      [databases.prefix],
    )
    for (const { datname } of rows) {
      assertTestDatabase(datname)
      await admin.query(`DROP DATABASE IF EXISTS ${admin.escapeIdentifier(datname)} WITH (FORCE)`)
    }
  }

  try {
    await dropAll()
    await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(databases.template.name)}`)
    // Sous-processus terminé avant la copie : `CREATE DATABASE ... TEMPLATE` refuse une base connectée.
    execSync("pnpm prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: databases.template.url },
      stdio: ["ignore", "ignore", "inherit"],
    })
    for (const worker of databases.workers) {
      await admin.query(
        `CREATE DATABASE ${admin.escapeIdentifier(worker.name)} TEMPLATE ${admin.escapeIdentifier(databases.template.name)}`,
      )
    }
  } finally {
    await admin.end()
  }

  project.provide(
    "testDatabaseUrls",
    databases.workers.map(({ url }) => url),
  )
}
