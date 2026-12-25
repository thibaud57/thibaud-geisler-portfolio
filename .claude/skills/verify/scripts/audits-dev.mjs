// Parcours des audits d'un projet contre le faux agent-os. Le dépôt : audit lancé par la modale, suivi sans recharger jusqu'à
// ses constats triés, une carte créée depuis un constat puis faite, un second audit qui ne laisse dans « Constats » que ce qui
// reste à traiter puis la suppression du premier. Le site : adresse saisie sur la fiche du projet, audit « Site » et son fil,
// constats avec leur page à côté de ceux du dépôt, carte qui donne la page avant le fichier. Hors `verify-all` : l'app doit
// tourner contre le faux (SKILL.md § Faux agent-os), dont l'adresse se passe par la même variable :
// `AGENT_OS_URL=<adresse> just verify audits-dev`. Projet semé en SQL, tout porte le préfixe du passage.

import {
  BASE, cleanupStage, closeAdmin, content, fakeApi, flat, interruptRuns, moveRun, one, openAdmin, play, purgeDevProject,
  requireFakeAgentOs, runPrefix, sampleErrors, scriptFake, seedDevProject, sendRunEvents, shown, sql,
} from "./_common.mjs"

const prefix = runPrefix()
const repo = `acme/${prefix}-agent-veille`
const projectId = `${prefix}-projet`
const project = `${prefix} Agent de veille`
const AUDITS = "/admin/dev/audits"
const FINDINGS = "/admin/dev/audits/constats"
const PROJECTS = "/admin/dev/projets"
// L'app résout l'adresse avant de lancer : elle doit exister sur le DNS public. Le faux agent-os ne la visite jamais
const SITE = "https://example.com"
const SITE_HELP = "Un audit de site exige un dépôt et un site, à renseigner sur la fiche du projet."

const finding = (severity, category, title, location = {}) =>
  ({ severity, category, title: `${prefix} ${title}`, detail: "Constat fictif de vérification.", ...location })
const critical = finding("critical", "security", "Jeton écrit dans les logs", { path: "src/logs.ts", line: 8 })
const high = finding("high", "quality", "Flux lu sans délai d'expiration", { path: "src/feed.ts", line: 42 })
const medium = finding("medium", "dependency", "Dépendance de lecture à monter")
const low = finding("low", "docs", "Installation non décrite")
const slow = finding("high", "performance", "Contenu affiché en plus de 4 secondes", { page: "/" })
const unlabeled = finding("medium", "accessibility", "Image sans texte alternatif", { page: "/fr/services", path: "src/app/services/page.tsx" })
const undescribed = finding("low", "seo", "Description absente", { page: "/fr/contact" })

const task = (label, status) => ({
  label,
  status,
  started_at: status === "pending" ? null : new Date().toISOString(),
  finished_at: status === "completed" ? new Date().toISOString() : null,
})
const todo = { kind: "todo", tasks: [task("Sécurité", "completed"), task("Qualité", "in_progress"), task("Docs", "pending")] }
const siteNote = "Je relève les pages du sitemap."

const session = await openAdmin({ timeout: 60_000 })
const { page, errors, screens } = session
const state = { first: { url: "", runId: "" }, second: { url: "", runId: "" }, site: { url: "", runId: "" }, high: "", medium: "" }

// Un run relu par l'app au plus toutes les 15 s
const appears = (locator) => shown(locator, 45_000)
const main = () => content(page).filter({ visible: true })
const rowOf = (item) => screens.rows().filter({ hasText: item.title })
const listed = async (...items) => Promise.all(items.map((item) => rowOf(item).count()))
const auditRuns = () => sql(`select "runId" from dev_tracking."DevAudit" where "projectId" = '${projectId}'`).split("\n").filter(Boolean)
const auditCount = () => one(`select count(*) from dev_tracking."DevAudit" where "projectId" = '${projectId}'`)
const cards = () =>
  one(`select string_agg(concat_ws(' ', status, type, priority, origin), ', ' order by number) from dev_tracking."DevCard" where "projectId" = '${projectId}'`)
// Toute la valeur et non sa première ligne : les notes en tiennent plusieurs
const cardOf = (item, column) =>
  sql(`select ${column} from dev_tracking."DevCard" where "projectId" = '${projectId}' and title = '${item.title.replaceAll("'", "''")}'`)

// Témoin posé dans la page : un rechargement l'efface
const mark = () => page.evaluate(() => (window.__verifyMark = true))
const marked = () => page.evaluate(() => window.__verifyMark === true)

async function openLaunchForm() {
  await screens.openForm(AUDITS)
  await page.getByRole("button", { name: "Lancer un audit" }).click()
  return screens.titledDialog("Lancer un audit")
}

const launch = (form) => form.getByRole("button", { name: "Lancer", exact: true }).click()

// L'audit que la page vient d'ouvrir, une fois son adresse atteinte
async function openedAudit(previousUrl = "") {
  await page.waitForURL((url) => /\/admin\/dev\/audits\/(?!constats$)[^/]+$/.test(url.pathname) && url.href !== previousUrl)
  const id = new URL(page.url()).pathname.split("/").at(-1)
  return { url: page.url(), runId: one(`select "runId" from dev_tracking."DevAudit" where id = '${id}'`) }
}

async function createdFromRow(item) {
  await screens.toasts().filter({ hasText: "Carte créée" }).first().waitFor()
  const ref = `C-${cardOf(item, "number")}`
  await rowOf(item).getByRole("link", { name: ref, exact: true }).waitFor()
  return ref
}

await play(
  "audits-dev",
  [
    ["app contre le faux agent-os", () => requireFakeAgentOs(session.context)],
    ["préparation", async (report) => {
      seedDevProject({ id: projectId, name: project, repo })
      report.check(one(`select count(*) from dev_tracking."DevProject" where id = '${projectId}'`) === "1", "projet semé", project)
    }],
    ["lancement depuis la modale", async (report) => {
      const form = await openLaunchForm()
      await screens.choose(form, "Projet", project)
      await launch(form)
      state.first = await openedAudit()
      const { request } = await fakeApi(`/runs/${state.first.runId}`)
      report.check(request?.type === "audit" && request.repo === repo, "agent-os reçoit un audit du dépôt du projet", JSON.stringify(request))
      const waiting = await appears(main().getByText("Les constats arrivent d'un bloc à la fin de l'audit."))
      const queued = await main().getByText("Audit en file", { exact: true }).count()
      report.check(waiting && queued === 1, "la page de l'audit s'ouvre en file, constats annoncés pour la fin")
      await page.getByRole("button", { name: /^Runs en cours/ }).click()
      // Le toast du lancement nomme aussi le projet : la ligne se cherche dans le panneau
      const row = page.locator('[data-slot="popover-content"]').getByRole("listitem").filter({ hasText: project })
      const text = (await appears(row)) ? flat(await row.innerText()) : ""
      report.check(text.startsWith("Audit"), "le panneau des runs montre « Audit » et le projet", text)
      await page.keyboard.press("Escape")
    }],
    ["suivi sans recharger", async (report) => {
      await mark()
      await moveRun(state.first.runId, "running")
      await sendRunEvents(state.first.runId, todo)
      const running = await appears(main().getByText("Audit en cours.", { exact: true }))
      const tasks = await appears(main().getByText("Qualité", { exact: true }))
      report.check(running && tasks && (await marked()), "la page passe en cours avec la liste des tâches de la session")
    }],
    ["fin du run et constats triés", async (report) => {
      await scriptFake({
        findings: { [state.first.runId]: [medium, critical, high] },
        runs: { [state.first.runId]: { status: "done" } },
      })
      await appears(rowOf(critical))
      const titles = (await screens.rows().allInnerTexts()).map(flat)
      const order = [critical, high, medium].map(({ title }) => titles.findIndex((row) => row.includes(title)))
      report.check(order.join(" ") === "0 1 2", "les constats arrivent sans recharger, du plus grave au moins grave", order.join(" "))
      const summed = await appears(main().getByText("3 constats : 1 critique, 1 haute, 1 moyenne"))
      const done = await main().getByText(/^Audit terminé/).count()
      report.check(summed && done === 1 && (await marked()), "« Résultat » les compte par gravité, « Avancement » dit l'audit terminé")
    }],
    ["carte depuis la ligne d'un constat", async (report) => {
      await rowOf(high).getByRole("button", { name: `Créer une carte pour ${high.title}` }).click()
      state.high = await createdFromRow(high)
      const saved = cards()
      report.check(saved === "BACKLOG AUDIT HAUTE AUDIT", "carte Audit de priorité Haute en Backlog", saved)
      const row = flat(await rowOf(high).innerText())
      const creators = await page.getByRole("button", { name: `Créer une carte pour ${high.title}` }).count()
      report.check(row.includes("Carte créée") && creators === 0, "le constat affiche « Carte créée » et son numéro, sans plus proposer d'en créer une", row)
      await rowOf(high).getByRole("link", { name: state.high, exact: true }).click()
      const sheet = screens.titledDialog(high.title)
      await sheet.waitFor()
      const text = flat(await sheet.innerText())
      report.check(text.includes(state.high) && text.includes(high.detail) && text.includes("src/feed.ts:42"), "sa fiche porte le détail et le chemin avec sa ligne", text.slice(0, 120))
    }],
    ["carte depuis la fiche d'un constat", async (report) => {
      await screens.openForm(new URL(state.first.url).pathname)
      await rowOf(medium).getByText(medium.title, { exact: true }).click()
      await screens.titledDialog(medium.title).getByRole("button", { name: "Créer une carte" }).click()
      state.medium = await createdFromRow(medium)
      const saved = cards()
      report.check(saved === "BACKLOG AUDIT HAUTE AUDIT, BACKLOG AUDIT MOYENNE AUDIT", "seconde carte, de priorité Moyenne", saved)
    }],
    ["carte faite", async (report) => {
      await screens.goto(`/admin/dev/kanban?detail=${cardOf(high, "id")}`)
      await screens.titledDialog(high.title).getByRole("button", { name: "Modifier" }).click()
      const form = screens.titledDialog(`Modifier ${high.title}`)
      await screens.choose(form, "Statut", "Fait")
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Carte mise à jour" }).first().waitFor()
      await screens.openForm(new URL(state.first.url).pathname)
      const fixed = flat(await rowOf(high).innerText())
      const open = flat(await rowOf(medium).innerText())
      report.check(fixed.includes("Corrigé") && open.includes("Carte créée"), "carte passée « Fait » : son constat affiche « Corrigé », l'autre reste « Carte créée »", fixed)
    }],
    ["second audit", async (report) => {
      await page.getByRole("button", { name: "Relancer", exact: true }).click()
      state.second = await openedAudit(state.first.url)
      await scriptFake({ findings: { [state.second.runId]: [low] }, runs: { [state.second.runId]: { status: "done" } } })
      report.check(await appears(rowOf(low)), "« Relancer » ouvre un nouvel audit, qui reçoit son constat", state.second.runId)
      await screens.openList(FINDINGS)
      await screens.search(prefix)
      const counts = await listed(low, medium, high, critical)
      report.check(counts.join(" ") === "1 1 0 0", "« Constats » : le dernier audit et la carte encore ouverte, ni le corrigé ni l'ancien sans carte", counts.join(" "))
      await screens.openForm(new URL(state.first.url).pathname)
      await rowOf(critical).waitFor()
      const kept = await listed(critical, high, medium, low)
      report.check(kept.join(" ") === "1 1 1 0", "la page du premier audit montre toujours ses trois constats", kept.join(" "))
    }],
    ["suppression du premier audit", async (report) => {
      // Le résumé de ses constats désigne la ligne : les deux audits portent le même nom
      const firstAudit = () => screens.rows().filter({ hasText: "dont 1 critique" })
      await screens.openList(AUDITS)
      await screens.search(prefix)
      await firstAudit().getByRole("button", { name: /^Supprimer/ }).click()
      const confirm = page.getByRole("alertdialog")
      const warning = flat(await confirm.innerText())
      await confirm.getByRole("button", { name: "Supprimer", exact: true }).click()
      await screens.toasts().filter({ hasText: "Audit supprimé" }).first().waitFor()
      await firstAudit().waitFor({ state: "detached" })
      report.check(warning.includes("Ses 3 constats partent avec lui"), "la confirmation annonce le sort des constats et des cartes", warning)
      // La relecture des runs rend encore le run supprimé : il ne doit pas recréer l'audit
      await screens.openList(AUDITS)
      await screens.search(prefix)
      const back = await firstAudit().count()
      const left = one(`select (select count(*) from dev_tracking."DevFinding" f join dev_tracking."DevAudit" a on a.id = f."auditId" where a."projectId" = '${projectId}')
        || ' ' || (select count(*) from dev_tracking."DevCard" where "projectId" = '${projectId}')`)
      report.check(back === 0 && auditCount() === "1" && left === "1 2", "l'audit part avec ses constats, les deux cartes restent, il ne revient pas", `${auditCount()} audit, ${left}`)
    }],
    ["projet sans site absent de « Site »", async (report) => {
      const form = await openLaunchForm()
      await screens.choose(form, "Projet", project)
      await screens.choose(form, "Audit", "Site")
      const field = form.getByRole("combobox", { name: "Projet", exact: true })
      const emptied = await appears(field.getByText("Choisir un projet"))
      await launch(form)
      const refused = await appears(form.getByText("Choisissez un projet", { exact: true }))
      report.check(emptied && refused && auditCount() === "1", "choisi sous « Dépôt », il quitte le champ sous « Site », un lancement sans projet se refuse dessous", `${auditCount()} audit`)
      await field.click()
      await page.getByPlaceholder("Rechercher un projet").waitFor()
      const offered = await page.getByRole("option", { name: project }).count()
      await page.keyboard.press("Escape")
      // La modale reste hors du rôle « dialog » le temps que la liste se ferme : l'aide s'attend
      const helped = await appears(form.getByText(SITE_HELP))
      report.check(offered === 0 && helped, "le projet sans site n'est pas proposé, l'aide dit ce qu'un audit de site exige", `${offered} proposé`)
      await form.getByRole("button", { name: "Annuler" }).click()
    }],
    ["adresse saisie sur la fiche du projet", async (report) => {
      await screens.openForm(`${PROJECTS}/${projectId}`)
      await page.getByRole("textbox", { name: "Site", exact: true }).fill(SITE)
      await screens.save(page)
      await page.waitForURL(`${BASE}${PROJECTS}`)
      const stored = one(`select "siteUrl" from dev_tracking."DevProject" where id = '${projectId}'`)
      report.check(stored === SITE, "la fiche enregistre l'adresse du site", stored)
    }],
    ["lancement d'un audit du site", async (report) => {
      const form = await openLaunchForm()
      await screens.choose(form, "Audit", "Site")
      await screens.choose(form, "Projet", project)
      await launch(form)
      state.site = await openedAudit()
      const { request } = await fakeApi(`/runs/${state.site.runId}`)
      report.check(request?.type === "audit" && request.repo === repo && request.site === SITE, "agent-os reçoit un audit avec l'adresse du site", JSON.stringify(request))
      const titled = await appears(main().getByRole("heading", { name: "Audit du site" }))
      report.check(titled, "sa page s'ouvre sous « Audit du site »")
    }],
    ["fil de l'audit du site", async (report) => {
      await moveRun(state.site.runId, "running")
      await sendRunEvents(state.site.runId, { kind: "text", text: siteNote, starts_message: true })
      await main().getByRole("button", { name: "Ouvrir le fil du run : En cours" }).click()
      const panel = page.locator('[data-slot="floating-panel"]')
      const written = await appears(panel.getByText(siteNote))
      const text = written ? flat(await panel.innerText()) : ""
      report.check(written && text.includes("Audit du site"), "le fil montre ce que la session écrit et l'audit dont il vient", text.slice(0, 120))
      await panel.getByRole("button", { name: "Fermer" }).click()
    }],
    ["constats du site avec leur page", async (report) => {
      await scriptFake({
        findings: { [state.site.runId]: [undescribed, slow, unlabeled] },
        runs: { [state.site.runId]: { status: "done" } },
      })
      await appears(rowOf(undescribed))
      const paged = flat(await rowOf(undescribed).innerText())
      const filed = flat(await rowOf(unlabeled).innerText())
      report.check(
        paged.includes("/fr/contact") && filed.includes(unlabeled.path) && !filed.includes(unlabeled.page),
        "sous le titre : le fichier, sinon la page",
        `${paged} | ${filed}`,
      )
      await screens.openList(FINDINGS)
      await screens.search(prefix)
      const both = await listed(slow, unlabeled, undescribed, low)
      report.check(both.join(" ") === "1 1 1 1", "« Constats » montre ceux du site à côté de ceux du dépôt", both.join(" "))
      await screens.search(unlabeled.page)
      const byPage = await listed(unlabeled, undescribed, low)
      report.check(byPage.join(" ") === "1 0 0", "la recherche trouve un constat par sa page, même sous son fichier", byPage.join(" "))
      await screens.search("Audit du site")
      const byAudit = await listed(slow, unlabeled, undescribed, low)
      report.check(byAudit.join(" ") === "1 1 1 0", "la recherche connaît le nom de l'audit", byAudit.join(" "))
    }],
    ["carte depuis un constat du site", async (report) => {
      await screens.openForm(new URL(state.site.url).pathname)
      await rowOf(unlabeled).getByText(unlabeled.title, { exact: true }).click()
      const sheet = screens.titledDialog(unlabeled.title)
      await sheet.waitFor()
      const text = flat(await sheet.innerText())
      const place = text.indexOf(`Page ${unlabeled.page}`)
      report.check(place > -1 && place < text.indexOf(`Chemin ${unlabeled.path}`), "sa fiche donne la page puis le chemin", text.slice(0, 160))
      await sheet.getByRole("button", { name: "Créer une carte" }).click()
      await createdFromRow(unlabeled)
      const notes = cardOf(unlabeled, "notes")
      report.check(notes === `${unlabeled.detail}\n\n${unlabeled.page}\n${unlabeled.path}`, "les notes de la carte donnent la page avant le fichier", JSON.stringify(notes))
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    // Plus aucune lecture des runs pendant que les données partent
    await stage("page", () => page.goto(`${BASE}/api/health`))
    const runs = () => [state.first.runId, state.second.runId, state.site.runId, ...auditRuns()].filter(Boolean)
    await stage("runs du faux agent-os", () => interruptRuns(new Set(runs())))
    await stage("données", () => {
      // Le run d'un audit supprimé par l'écran a laissé sa trace, sans lien avec le projet
      const ids = runs().map((runId) => `'${runId}'`).join(",")
      if (ids) sql(`delete from dev_tracking."DevIgnoredRun" where "runId" in (${ids})`)
      const left = purgeDevProject(projectId)
      const ignored = ids ? one(`select count(*) from dev_tracking."DevIgnoredRun" where "runId" in (${ids})`) : "0"
      report.check(left === "0 0" && auditCount() === "0" && ignored === "0", "nettoyage : ni carte, ni projet, ni audit, ni run écarté restant", `${left} ${ignored}`)
    })
    await stage("déconnexion", async () => {
      const failure = await closeAdmin(session)
      report.check(failure === null, "déconnexion de la session admin", failure ?? "")
    })
  },
)
