import { readFileSync } from "node:fs"

import { Client } from "pg"

import { failureReason } from "./failure-reason.mjs"

// SQL reçu sur l'entrée standard, joué sur DATABASE_URL et rendu comme `psql -A -t`. Lancé par `node` seul, sans
// tsx ni import de l'app : les scénarios de /verify l'appellent à chaque lecture
try {
  const url = process.env["DATABASE_URL"]
  if (!url) throw new Error("DATABASE_URL absente")
  // Valeurs en texte brut, telles que PostgreSQL les écrit
  const client = new Client({
    connectionString: url,
    connectionTimeoutMillis: 5_000,
    types: { getTypeParser: () => (value: string) => value },
  })
  await client.connect()
  try {
    // rowMode array : deux colonnes de même nom (?column?) se fondraient dans un objet
    const results = await client.query<(string | null)[]>({
      text: readFileSync(0, "utf8"),
      rowMode: "array",
    })
    // Plusieurs instructions : pg rend un tableau de résultats
    const rows = [results].flat().flatMap((result) => result.rows)
    process.stdout.write(
      rows.map((row) => `${row.map((value) => value ?? "").join("|")}\n`).join(""),
    )
  } finally {
    await client.end()
  }
} catch (error) {
  process.stderr.write(failureReason(error))
  process.exitCode = 1
}
