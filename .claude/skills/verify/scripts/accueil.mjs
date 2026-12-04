// Parcours de l'accueil : une action à faire datée d'hier figure dans les actions du jour, en retard de 1 j,
// sa vue détail s'ouvre sans quitter l'accueil et se ferme au retour du navigateur.

import { crmLeft, play, runPrefix, openAdmin, closeAdmin, purgeCrmLeftovers, sampleErrors, personId, sql } from "./_common.mjs"

const prefix = runPrefix()
const names = {
  person: `${prefix} Exemple`,
  email: `${prefix}@example.com`,
  action: `${prefix} relance`,
}

const session = await openAdmin({ timeout: 60_000 })
const { page, errors, screens } = session
const ids = { person: "" }
const todayRow = () =>
  // Le calendrier du mois porte la même action : la ligne se lit dans la card « Actions du jour »
  page
    .locator('[data-slot="card"]')
    .filter({ hasText: "Actions du jour" })
    .getByRole("button", { name: new RegExp(names.action) })

await play(
  "accueil",
  [
    ["actions du jour", async (report) => {
      await screens.createLead({ name: names.person, email: names.email })
      ids.person = personId(names.email)
      await screens.createAction({ title: names.action, person: names.person })
      sql(`update freelance."ProspectingAction" set "occurredAt" = now() - interval '1 day' where title = '${names.action}'`)
      await screens.goto("/admin")
      const title = page.locator("main h1:visible").first()
      await title.waitFor()
      report.check((await title.innerText()).startsWith("Bonjour"), "accueil : salutation en titre", await title.innerText())
      await todayRow().waitFor()
      const row = (await todayRow().innerText()).replace(/\s+/g, " ")
      report.check(
        row.includes("En retard de 1 j") && row.includes(names.person),
        "actions du jour : l'action d'hier, en retard de 1 j, avec sa personne",
        row,
      )
      const main = await page.locator("main").innerText()
      report.check(main.includes("Suivi mission"), "suivi des missions en emplacement réservé")
      const calendar = await page.locator('[data-slot^="event-calendar"]').count()
      report.check(calendar > 0, "calendrier du mois rendu", `${calendar} élément(s) de calendrier`)
    }],
    ["vue détail", async (report) => {
      // Un clic parti avant la fin de l'hydratation est perdu
      await page.waitForTimeout(1500)
      await todayRow().click()
      await screens.dialog().waitFor()
      const opened = new URL(page.url())
      report.check(
        opened.pathname === "/admin" && opened.searchParams.has("detail"),
        "un clic ouvre la vue détail sans quitter l'accueil",
        `${opened.pathname}${opened.search}`,
      )
      await page.goBack()
      await screens.dialog().waitFor({ state: "hidden" })
      const closed = new URL(page.url())
      report.check(
        closed.pathname === "/admin" && !closed.searchParams.has("detail"),
        "retour du navigateur : vue détail fermée, adresse sans la fiche",
        `${closed.pathname}${closed.search}`,
      )
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
    ["suppression", async (report) => {
      await screens.deleteRow("/admin/actions-prospection", names.action)
      const left = crmLeft(prefix, { people: [ids.person].filter(Boolean) })
      report.check(left.actions === 0, "relance supprimée par l'écran du journal", JSON.stringify(left))
    }],
  ],
  async (report) => {
    // Le SQL passe en premier : un serveur tombé pendant le passage ne doit rien laisser dans la base réelle
    const people = [ids.person].filter(Boolean)
    const purged = purgeCrmLeftovers(prefix, { people })
    report.check(purged.left === 0, "aucune ligne du passage ne reste en base", `${purged.removed} retirée(s) en fin de passage`)
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
