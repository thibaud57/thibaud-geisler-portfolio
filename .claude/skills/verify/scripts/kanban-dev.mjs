// Parcours d'une carte de Dev sur un projet semé en SQL : créée depuis le board, glissée de Backlog à Prêt et retrouvée après
// rechargement, sa référence de sub-project refusée à une seconde carte, une carte faite de 31 jours absente du board sur
// 30 jours mais présente au journal, puis supprimée par le journal. Tout porte le préfixe du passage.

import { cleanupStage, closeAdmin, flat, one, openAdmin, play, runPrefix, sampleErrors, sql } from "./_common.mjs"

const prefix = runPrefix()
const names = {
  project: `${prefix} Agent de veille`,
  card: `${prefix} Alerte quand une source tombe`,
  second: `${prefix} Alerte en double`,
  done: `${prefix} Importer les sources`,
  subproject: "alertes/01-schema",
}
const projectId = `${prefix}-projet`
const BOARD = "/admin/dev/kanban/board"
const JOURNAL = "/admin/dev/kanban"

const session = await openAdmin({ timeout: 60_000 })
const { page, errors, screens } = session
const state = { ref: "" }

const stored = (title, column) => one(`select ${column} from dev_tracking."DevCard" where "projectId" = '${projectId}' and title = '${title}'`)
const cardCount = () => one(`select count(*) from dev_tracking."DevCard" where "projectId" = '${projectId}'`)
const boardCard = (title, status) => screens.column(status).locator("[data-slot=kanban-item]", { hasText: title })

// Formulaire ouvert depuis l'en-tête du board, projet et référence saisis, sans enregistrer
async function fillNewCard(title) {
  await page.getByRole("button", { name: "Nouvelle carte" }).click()
  const form = screens.titledDialog("Nouvelle carte")
  await form.getByRole("textbox", { name: "Titre", exact: true }).fill(title)
  await screens.choose(form, "Projet", names.project)
  await form.getByRole("textbox", { name: "Spec et plan", exact: true }).fill(names.subproject)
  return form
}

await play(
  "kanban-dev",
  [
    ["préparation", async (report) => {
      sql(`
        insert into dev_tracking."DevProject" (id, name, description, status, repo, "updatedAt")
          values ('${projectId}', '${names.project}', 'Projet fictif de vérification.', 'CONCEPTION', 'acme/${prefix}-agent-veille', now());
      `)
      report.check(one(`select count(*) from dev_tracking."DevProject" where id = '${projectId}'`) === "1", "projet semé", names.project)
    }],
    ["création par l'écran", async (report) => {
      await screens.openForm(BOARD)
      const form = await fillNewCard(names.card)
      await screens.choose(form, "Priorité", "Haute")
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Carte créée" }).first().waitFor()
      await boardCard(names.card, "BACKLOG").waitFor()
      state.ref = `C-${stored(names.card, "number")}`
      const saved = stored(names.card, `concat_ws(' ', status, type, priority, origin, subproject)`)
      report.check(saved === `BACKLOG FEATURE HAUTE ADMIN ${names.subproject}`, "la carte est créée en Backlog, Feature, Haute", saved)
      const label = await boardCard(names.card, "BACKLOG").getAttribute("aria-label")
      const text = flat(await boardCard(names.card, "BACKLOG").innerText())
      report.check(
        label === `${names.card}, Haute, Feature, ${names.project}, ${state.ref}` && text.includes(`Feature · ${names.project}`) && text.includes(state.ref),
        "sa carte montre le type, le projet et le numéro, la priorité dans son nom accessible",
        label,
      )
    }],
    ["glisser", async (report) => {
      await screens.dragCard(names.card, "PRET")
      await screens.toasts().filter({ hasText: "Carte déplacée" }).first().waitFor()
      const toast = flat(await screens.toasts().filter({ hasText: "Carte déplacée" }).first().innerText())
      const saved = await screens.eventually(() => stored(names.card, "status") === "PRET")
      report.check(saved && toast.includes("Backlog → Prêt"), "glissée de Backlog à Prêt : toast et statut enregistré", toast)
      await screens.openForm(BOARD)
      await boardCard(names.card, "PRET").waitFor()
      const inBacklog = await boardCard(names.card, "BACKLOG").count()
      report.check(inBacklog === 0, "après rechargement, la carte reste dans la colonne Prêt", `${inBacklog} carte(s) en Backlog`)
    }],
    ["référence déjà prise", async (report) => {
      const form = await fillNewCard(names.second)
      await screens.save(form)
      await form.getByText(`Déjà sur la carte ${state.ref}`).waitFor()
      const title = await form.getByRole("textbox", { name: "Titre", exact: true }).inputValue()
      const subproject = await form.getByRole("textbox", { name: "Spec et plan", exact: true }).inputValue()
      report.check(
        title === names.second && subproject === names.subproject && cardCount() === "1",
        "la référence prise est refusée sous son champ, la saisie reste, rien n'est écrit",
        `${cardCount()} carte(s)`,
      )
      await form.getByRole("button", { name: "Annuler" }).click()
      await form.waitFor({ state: "hidden" })
    }],
    ["carte faite depuis 31 jours", async (report) => {
      sql(`
        insert into dev_tracking."DevCard" (id, "projectId", title, type, priority, status, origin, "updatedAt")
          values ('${prefix}-faite', '${projectId}', '${names.done}', 'DOCS', 'BASSE', 'FAIT', 'ADMIN', now());
        update dev_tracking."DevCard" set "updatedAt" = now() - interval '31 days' where "projectId" = '${projectId}';
      `)
      await screens.openForm(BOARD)
      await boardCard(names.card, "PRET").waitFor()
      const hidden = await boardCard(names.done, "FAIT").count()
      report.check(hidden === 0, "sur 30 jours le board masque la carte faite et garde la carte ouverte du même âge", `${hidden} carte(s) en Fait`)
      await screens.choose(page, "Période", "Toute la période")
      await boardCard(names.done, "FAIT").waitFor()
      report.check(true, "« Toute la période » fait apparaître la carte faite")
      await screens.openList(JOURNAL)
      await screens.search(prefix)
      const listed = await screens.rows().filter({ hasText: names.done }).count()
      report.check(listed === 1, "le journal la liste sans réglage de période", `${listed} ligne(s)`)
    }],
    ["suppression par l'écran", async (report) => {
      await screens.deleteRow(JOURNAL, names.card)
      await screens.rows().filter({ hasText: names.card }).waitFor({ state: "detached" })
      await screens.openForm(BOARD)
      await screens.column("PRET").waitFor()
      const onBoard = await page.locator("[data-slot=kanban-item]", { hasText: names.card }).count()
      report.check(onBoard === 0 && cardCount() === "1", "la carte quitte le journal, le board et la base, l'autre reste", `${cardCount()} carte(s)`)
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    await stage("données", () => {
      // Les cartes d'abord : le projet en restreint la suppression
      sql(`
        delete from dev_tracking."DevCard" where "projectId" = '${projectId}';
        delete from dev_tracking."DevProject" where id = '${projectId}';
      `)
      const left = one(`select (select count(*) from dev_tracking."DevCard" where "projectId" = '${projectId}')
        || ' ' || (select count(*) from dev_tracking."DevProject" where id = '${projectId}')`)
      report.check(left === "0 0", "nettoyage : ni carte ni projet restant", left)
    })
    await stage("déconnexion", async () => {
      const failure = await closeAdmin(session)
      report.check(failure === null, "déconnexion de la session admin", failure ?? "")
    })
  },
)
