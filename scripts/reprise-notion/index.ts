import { readFileSync } from "node:fs"

import { z } from "zod"

import { env } from "@/env"
import { prisma } from "@/lib/prisma"

import { importFileSchema, LISTS, prepare } from "./import-file"
import { countCrmRows, expectedCounts, fetchMissingLogos, planReplacement, writeAll } from "./write"

const [filePath, flag, ...rest] = process.argv.slice(2)
if (!filePath || rest.length > 0 || (flag !== undefined && flag !== "--write")) {
  throw new Error("Usage : just reprise-notion <fichier> [--write]")
}
const write = flag === "--write"

// La production ne se remplit que par dump (docs/PRODUCTION.md) : le script n'écrit que dans une base locale
const { hostname, pathname } = new URL(env.DATABASE_URL)
if (hostname !== "localhost" && hostname !== "127.0.0.1") {
  throw new Error(`DATABASE_URL doit viser une base locale, reçu ${hostname}`)
}
const database = pathname.slice(1)
if (database !== "portfolio_dev") {
  throw new Error(`DATABASE_URL doit viser la base portfolio_dev, reçu ${database}`)
}
// Les logos suivent le même chemin que la base : bucket de dev, copiés en production par la procédure
if (!env.R2_ADMIN_BUCKET.endsWith("-dev")) {
  throw new Error(`R2_ADMIN_BUCKET doit viser un bucket de dev, reçu ${env.R2_ADMIN_BUCKET}`)
}

const parsed = importFileSchema.safeParse(JSON.parse(readFileSync(filePath, "utf8")))
if (!parsed.success) {
  console.error(z.prettifyError(parsed.error))
  process.exit(1)
}
const file = parsed.data
const { prepared, issues: fileIssues } = prepare(file)

// Le plan se lit sur les entreprises et les personnes valides : une fiche refusée par son schéma y passerait pour absente de Notion, donc à supprimer
if (
  prepared.companies.length < file.companies.length ||
  prepared.persons.length < file.persons.length
) {
  for (const issue of fileIssues) console.log(`[${issue.list}] ${issue.key} : ${issue.message}`)
  console.log(`${fileIssues.length} point(s) à trancher, plan non calculé : rien n'est écrit`)
  await prisma.$disconnect()
  process.exit(1)
}

const { plan, issues: planIssues } = await planReplacement(prepared)
const issues = [...fileIssues, ...planIssues]

const before = await countCrmRows()
const expected = await expectedCounts(prepared, plan)

console.table(
  Object.fromEntries(
    LISTS.map((list) => [
      list,
      {
        fichier: file[list].length,
        valides: prepared[list].length,
        "base avant": before[list],
        "base attendue": expected[list],
      },
    ]),
  ),
)

const { update, create, remove, keep } = plan.companies
console.log(
  `Entreprises : ${update.size} mise(s) à jour, ${create.length} créée(s), ${remove.length} supprimée(s), ${keep.length} gardée(s) hors de Notion`,
)
for (const { slug } of remove) console.log(`[supprimée] ${slug}`)
for (const { slug } of keep) console.log(`[gardée, au relevé] ${slug}`)
for (const { key, reason } of plan.excludedPersons)
  console.log(`[personne exclue] ${key} : ${reason}`)
for (const issue of issues) console.log(`[${issue.list}] ${issue.key} : ${issue.message}`)
process.exitCode = issues.length > 0 ? 1 : 0

if (issues.length > 0) {
  console.log(`${issues.length} point(s) à trancher : rien n'est écrit`)
} else {
  const { counts, committed } = await writeAll(
    prepared,
    plan,
    expected,
    write ? "commit" : "rollback",
  )
  console.log(
    committed
      ? "Reprise écrite en une transaction"
      : write
        ? "Comptes inattendus : écriture annulée, rien n'est écrit"
        : "Simulation : écriture jouée en une transaction puis annulée, rien n'est écrit",
  )
  console.table(
    Object.fromEntries(
      LISTS.map((list) => [list, { attendue: expected[list], base: counts[list] }]),
    ),
  )
  for (const list of LISTS) {
    if (counts[list] !== expected[list]) {
      console.log(
        `[base] ${list} : ${counts[list]} ligne(s) en base pour ${expected[list]} attendue(s)`,
      )
      process.exitCode = 1
    }
  }
  if (committed) {
    const failures = await fetchMissingLogos(prepared, plan)
    for (const failure of failures) console.log(`[logo] ${failure.slug} : ${failure.reason}`)
    console.log(`Logos : ${failures.length} échec(s), à déposer depuis la page de l'entreprise`)
  }
}

await prisma.$disconnect()
