// Parcours d'une carte de Dev sur un projet semé en SQL : créée depuis le board, glissée de Backlog à Prêt et retrouvée après
// rechargement, sa référence de sub-project refusée à une seconde carte, le board cherché par numéro et filtré par projet,
// une carte supprimée ailleurs puis glissée, le board au téléphone, une carte faite de 31 jours absente du board sur
// 30 jours mais présente au journal, puis supprimée par le journal. Tout porte le préfixe du passage.

import {
  checkedSignOut, cleanupStage, consoleStep, flat, one, openAdmin, overflows, play, purgeDevProject, runPrefix,
  seedDevCard, seedDevProject, sql,
} from "./_common.mjs"

const prefix = runPrefix()
const names = {
  project: `${prefix} Agent de veille`,
  card: `${prefix} Alerte quand une source tombe`,
  second: `${prefix} Alerte en double`,
  done: `${prefix} Importer les sources`,
  otherProject: `${prefix} Assistant de facturation`,
  other: `${prefix} Exporter les factures`,
  gone: `${prefix} Carte supprimée ailleurs`,
  subproject: "alertes/01-schema",
}
const projectId = `${prefix}-projet`
const otherProjectId = `${prefix}-autre-projet`
const BOARD = "/admin/dev/kanban/board"
const JOURNAL = "/admin/dev/kanban"

const session = await openAdmin({ timeout: 60_000 })
const { page, errors, screens } = session
const state = { ref: "" }

const stored = (title, column) => one(`select ${column} from dev_tracking."DevCard" where "projectId" = '${projectId}' and title = '${title}'`)
const cardCount = () => one(`select count(*) from dev_tracking."DevCard" where "projectId" = '${projectId}'`)
const { boardCard } = screens

async function readyColumn() {
  const ready = screens.column("PRET")
  return {
    mine: await boardCard(names.card, "PRET").count(),
    other: await boardCard(names.other, "PRET").count(),
    counter: Number(await ready.locator("[data-slot=card-header] [data-slot=badge]").innerText()),
    cards: await ready.locator("[data-slot=kanban-item]").count(),
  }
}

// Remplit le formulaire sans l'enregistrer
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
      seedDevProject({ id: projectId, name: names.project, repo: `acme/${prefix}-agent-veille` })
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
    ["board cherché et filtré", async (report) => {
      seedDevProject({ id: otherProjectId, name: names.otherProject, repo: `acme/${prefix}-assistant-facturation` })
      seedDevCard({ id: `${prefix}-autre`, projectId: otherProjectId, title: names.other, status: "PRET" })
      await screens.openForm(BOARD)
      await boardCard(names.other, "PRET").waitFor()
      const all = await readyColumn()
      await screens.search(state.ref)
      const searched = await readyColumn()
      report.check(
        all.mine === 1 && all.other === 1 && searched.mine === 1 && searched.other === 0 && searched.counter === searched.cards && searched.counter < all.counter,
        "cherchée par son numéro, la carte reste seule, le compteur de la colonne suit",
        `${state.ref} : ${JSON.stringify(all)} puis ${JSON.stringify(searched)}`,
      )
      await screens.search("")
      await page.getByRole("button", { name: "Filtres" }).click()
      await page.getByRole("checkbox", { name: names.project }).click()
      await page.keyboard.press("Escape")
      await page.waitForTimeout(600)
      const filtered = await readyColumn()
      report.check(
        filtered.mine === 1 && filtered.other === 0 && filtered.counter === 1,
        "filtré sur un projet, le board ne garde que ses cartes, compteur compris",
        JSON.stringify(filtered),
      )
    }],
    ["carte supprimée ailleurs", async (report) => {
      seedDevCard({ id: `${prefix}-disparue`, projectId, title: names.gone, status: "BACKLOG" })
      await screens.openForm(BOARD)
      await boardCard(names.gone, "BACKLOG").waitFor()
      sql(`delete from dev_tracking."DevCard" where id = '${prefix}-disparue'`)
      await screens.dragCard(names.gone, "PRET")
      await screens.toasts().filter({ hasText: "Cette carte n'existe plus" }).first().waitFor()
      const left = page.locator("[data-slot=kanban-item]", { hasText: names.gone })
      await left.first().waitFor({ state: "detached" })
      const kept = await boardCard(names.card, "PRET").count()
      report.check((await left.count()) === 0 && kept === 1, "glissée, elle est dite disparue et quitte le board, les autres restent", `${await left.count()} carte(s)`)
    }],
    ["board au téléphone", async (report) => {
      const { width, height } = page.viewportSize()
      await page.setViewportSize({ width: 390, height: 844 })
      await screens.openForm(BOARD)
      await screens.column("BACKLOG").waitFor()
      const last = await screens.column("FAIT").evaluate((column) => {
        let frame = column.parentElement
        while (frame && getComputedStyle(frame).overflowX !== "auto") frame = frame.parentElement
        const scrolls = frame !== null && frame.scrollWidth > frame.clientWidth
        if (scrolls) frame.scrollLeft = frame.scrollWidth
        const { left, right } = column.getBoundingClientRect()
        return { scrolls, left: Math.round(left), right: Math.round(right) }
      })
      const wide = await overflows(page)
      report.check(
        last.scrolls && last.left >= 0 && last.right <= 390 && !wide,
        "à 390 px les colonnes défilent dans leur cadre jusqu'à la dernière, la page ne déborde pas",
        JSON.stringify({ ...last, wide }),
      )
      await page.setViewportSize({ width, height })
    }],
    ["carte faite depuis 31 jours", async (report) => {
      seedDevCard({ id: `${prefix}-faite`, projectId, title: names.done, type: "DOCS", priority: "BASSE", status: "FAIT" })
      sql(`update dev_tracking."DevCard" set "updatedAt" = now() - interval '31 days' where "projectId" = '${projectId}';`)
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
    consoleStep(errors),
  ],
  async (report) => {
    const stage = cleanupStage(report)
    await stage("données", () => {
      const left = [projectId, otherProjectId].map(purgeDevProject)
      report.check(left.every((counts) => counts === "0 0"), "nettoyage : ni carte ni projet restant", left.join(" | "))
    })
    await stage("déconnexion", () => checkedSignOut(report, session))
  },
)
