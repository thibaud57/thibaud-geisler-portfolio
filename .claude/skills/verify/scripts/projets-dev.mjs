// Parcours d'un projet de développement : créé par l'écran sans dépôt puis relu sur sa page, absent du sous-menu tant qu'il
// n'est pas actif, passé en Actif et ouvert depuis le menu, section « Ressenti » écrite par `dev_update` avec une clé du seul
// domaine `dev`, `dev_delete` refusé sur son journal, puis supprimé par l'écran sans toucher aux projets publics. Sans appel
// obligé à agent-os : le scénario tient qu'il réponde ou non. Tout porte le préfixe du passage.

import {
  apiKeyScreens, callTool, cleanupStage, closeAdmin, connectMcp, content, deleteArgs, flat, initializeStatus, one, openAdmin, play,
  refusalDetail, refusalOf, runPrefix, sampleErrors, sql, BASE,
} from "./_common.mjs"

const prefix = runPrefix()
const names = {
  project: `${prefix} Agent de veille`,
  description: "Veille des sorties, projet fictif de vérification.",
  key: `${prefix} agent`,
  section: "Périmètre tenu petit, envie de continuer.",
}
const LIST = "/admin/dev/projets"

// Lignes entières : toute écriture sur un projet public, date comprise, change l'empreinte
const publicProjects = () => one('select md5(string_agg(p::text, \',\' order by p.id)) from public."Project" p')
const untouched = publicProjects()
// Un projet perso libre des données de dev, lié sans être écrit. Son titre ne s'affiche dans aucun contrôle
const linked = one(`select p."titleFr" from public."Project" p where p.type = 'PERSONAL' and not exists
  (select 1 from dev_tracking."DevProjectPublicProject" l where l."projectId" = p.id) order by p.id limit 1`)

// Après les lectures : un SQL qui lève ne laisse aucune session ouverte
const session = await openAdmin()
const { page, errors, screens } = session
const { createKey, deleteKey } = apiKeyScreens(page)

const state = { id: "", client: null, key: "" }
const stored = (column) => one(`select ${column} from dev_tracking."DevProject" where id = '${state.id}'`)
const menuEntry = () => page.locator(`[data-slot="sidebar"] a[href="${LIST}/${state.id}"]`)
const editor = () => page.locator("main form .ProseMirror").filter({ visible: true })
const listedRow = async () => {
  await screens.openList(LIST)
  await screens.search(prefix)
  return screens.rows().filter({ hasText: names.project })
}
const openProject = async () => {
  await screens.openForm(`${LIST}/${state.id}`)
  await editor().waitFor()
}

await play(
  "projets-dev",
  [
    ["création sans dépôt", async (report) => {
      await screens.openForm(`${LIST}/nouveau`)
      await page.getByRole("textbox", { name: "Nom", exact: true }).fill(names.project)
      await page.getByRole("textbox", { name: "Description", exact: true }).fill(names.description)
      if (linked) {
        await screens.choose(page, "Projets publics", linked, linked)
        await page.keyboard.press("Escape")
      } else report.note("aucun projet public perso libre : création sans lien")
      await screens.save(page)
      await page.waitForURL(`${BASE}${LIST}`)
      state.id = one(`select id from dev_tracking."DevProject" where name = '${names.project}'`)
      const text = flat(await (await listedRow()).innerText())
      report.check(
        text.includes("Conception") && !text.includes("Rempli") && stored("repo") === "",
        "le projet créé figure dans la liste, en Conception, journal à écrire, sans dépôt",
      )
    }],
    ["page du projet", async (report) => {
      await openProject()
      const title = await content(page).locator("h1:visible").first().innerText()
      const name = await page.getByRole("textbox", { name: "Nom", exact: true }).inputValue()
      const journal = await editor().innerText()
      report.check(
        title === names.project && name === names.project && ["Technique", "Ressenti", "Pitch"].every((part) => journal.includes(part)),
        "la page relit le nom en h1 et dans son champ, le journal au gabarit",
      )
      const links = await content(page).getByText(/Projet public ·/).filter({ visible: true }).count()
      report.check(links === (linked ? 1 : 0), "« Fiches rattachées » liste le projet public choisi", String(links))
      const all = await page.locator(`[data-slot="sidebar"] a[href="${LIST}"]`).filter({ hasText: "Tous" }).count()
      report.check(all === 1 && (await menuEntry().count()) === 0, "sonde : le sous-menu montre « Tous », pas le projet en Conception")
    }],
    ["passage en Actif", async (report) => {
      await screens.choose(page, "Statut", "Actif")
      await screens.save(page)
      await page.waitForURL(`${BASE}${LIST}`)
      await menuEntry().click()
      await page.waitForURL(`${BASE}${LIST}/${state.id}`)
      report.check(stored("status") === "ACTIF", "le projet passé en Actif s'ouvre depuis son entrée du sous-menu")
    }],
    ["journal par les outils dev", async (report) => {
      state.key = await createKey(names.key, "Dev", { only: true })
      const statuses = [await initializeStatus("dev", state.key), await initializeStatus("crm", state.key)].join(" ")
      report.check(statuses === "200 403", "la clé du seul domaine dev ouvre /api/mcp/dev et pas /api/mcp/crm", statuses)
      state.client = await connectMcp("dev", state.key)
      await callTool(state.client, "dev_update", {
        entity: "dev-project",
        id: state.id,
        detailsSection: { heading: "Ressenti", content: names.section },
      })
      await openProject()
      const journal = flat(await editor().innerText())
      const positions = ["Technique", "Ressenti", names.section, "Pitch"].map((part) => journal.indexOf(part))
      report.check(
        positions.every((position, index) => position > (positions[index - 1] ?? -1)),
        "dev_update écrit sous « Ressenti », entre « Technique » et « Pitch », relu sur la page",
        positions.join(" < "),
      )
      report.check((await (await listedRow()).innerText()).includes("Rempli"), "la liste montre le journal « Rempli »")
      const refusal = await refusalOf(callTool(state.client, "dev_delete", deleteArgs("dev-project", state.id, names.project)))
      report.check(
        (refusal?.includes("written journal") ?? false) && stored("count(*)") === "1",
        "dev_delete d'un journal rempli est refusé, le projet reste",
        refusalDetail(refusal, 90),
      )
    }],
    ["suppression par l'écran", async (report) => {
      await screens.deleteRow(LIST, names.project)
      // Page neuve : le menu se relit, la liste peut être vide
      await screens.openForm(LIST)
      report.check(stored("count(*)") === "0" && (await menuEntry().count()) === 0, "le projet quitte la base et le sous-menu")
      report.check(publicProjects() === untouched, "les projets publics sont intacts, dates comprises")
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    const like = `'${prefix} %'`
    await stage("client MCP", () => state.client?.close())
    await stage("clé d'API", async () => {
      if (state.key) await deleteKey(names.key)
    })
    await stage("données", () => {
      // Les liens partent en cascade avec le projet
      sql(`
        delete from dev_tracking."DevProject" where name like ${like};
        delete from auth.apikey where name like ${like};
      `)
      const left = one(`select (select count(*) from dev_tracking."DevProject" where name like ${like})
        || ' ' || (select count(*) from auth.apikey where name like ${like})`)
      report.check(left === "0 0" && publicProjects() === untouched, "nettoyage : aucun projet ni clé restant, projets publics intacts", left)
    })
    await stage("déconnexion", async () => {
      const failure = await closeAdmin(session)
      report.check(failure === null, "déconnexion de la session admin", failure ?? "")
    })
  },
)
