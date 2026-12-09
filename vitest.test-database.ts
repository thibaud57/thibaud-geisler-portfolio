import { Client } from "pg"
import { beforeAll, inject } from "vitest"

import { assertTestDatabase } from "@/testing/test-database"
import { ALL_TEST_TABLES, truncateStatement } from "@/testing/test-tables"

// Un worker garde sa base pour toute la session : `VITEST_POOL_ID` va de 1 à `maxWorkers` depuis Vitest 5.
const url = inject("testDatabaseUrls")[Number(process.env["VITEST_POOL_ID"]) - 1]
if (url === undefined) {
  throw new Error(`Aucune base de test pour VITEST_POOL_ID=${process.env["VITEST_POOL_ID"]}`)
}

// Après vitest.env-loader.ts : `@next/env` pose DATABASE_URL s'il est absent, cette ligne a le dernier mot.
process.env["DATABASE_URL"] = url

// Un fichier ne vide que les tables qu'il écrit : sans ce reset complet, il verrait les lignes laissées
// par le fichier précédent du worker dans les tables qu'il se contente de lire.
// Connexion `pg` plutôt que Prisma : importer le client ici le figerait avant les `vi.mock` du fichier.
beforeAll(async () => {
  const client = new Client({ connectionString: url })
  await client.connect()
  try {
    const { rows } = await client.query<{ name: string }>("SELECT current_database() AS name")
    assertTestDatabase(rows[0]?.name ?? "")
    await client.query(truncateStatement(ALL_TEST_TABLES))
  } finally {
    await client.end()
  }
})
