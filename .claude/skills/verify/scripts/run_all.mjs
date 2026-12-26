// Joue les scénarios de `verify-all` à la suite, puis rend une ligne de synthèse par scénario.
// Séquentiel : les scénarios admin écrivent dans la même base.

import { spawnSync } from "node:child_process"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

import { NOT_PLAYED_EXIT_CODE } from "./_common.mjs"

// Seul endroit à compléter pour ajouter un scénario à `verify-all`
const SCENARIOS = [
  "visiteur-projets",
  "visiteur-preferences",
  "visiteur-consentement",
  "visiteur-pages",
  "visiteur-cv",
  "visiteur-langue",
  "visiteur-mobile",
  "referencement",
  "admin-acces",
  "admin-mobile",
  "accueil",
  "publication",
  "prospection",
  "calendrier",
  "opportunites-entretiens",
  "opportunite-acceptee",
  "suivi-mission",
  "chantiers-mission",
  "cra-mission",
  "facturation",
  "achats",
  "budget",
  "dettes",
  "investissement",
  "tresorerie",
  "previsionnel",
  "declarations",
  "historique-experiences",
  "projets-dev",
  "kanban-dev",
  "pull-request-dev",
  "signaux",
  "contacts",
  "opposition",
  "revue-hebdo",
  "agents-crm",
  "agents-portfolio",
  "agents-portfolio-suppression-depot",
  "agents-crm-suppression-depot",
  "agents-comptabilite",
  "agents-finances",
]
const { values } = parseArgs({ options: { help: { type: "boolean", short: "h" } }, strict: true })
if (values.help) {
  console.log(`Usage : just verify-all\nScénarios joués à la suite : ${SCENARIOS.join(", ")}`)
  process.exit(0)
}

const here = dirname(fileURLToPath(import.meta.url))
const VERDICTS = { 0: "PASS", [NOT_PLAYED_EXIT_CODE]: "NON JOUÉ" }

const results = SCENARIOS.map((name) => {
  console.log(`\n######## ${name}`)
  const started = Date.now()
  const { status } = spawnSync(process.execPath, [join(here, `${name}.mjs`)], { stdio: "inherit" })
  return { name, verdict: VERDICTS[status] ?? "FAIL", seconds: Math.round((Date.now() - started) / 1000) }
})
const count = (verdict) => results.filter((result) => result.verdict === verdict).length

console.log("\n######## synthèse")
for (const { name, verdict, seconds } of results) console.log(`${verdict}  ${name} en ${seconds} s`)
const failed = count("FAIL")
console.log(`== verify-all : ${failed ? "FAIL" : "PASS"} (${failed} échec(s), ${count("NON JOUÉ")} non joué(s))`)
process.exit(failed ? 1 : 0)
