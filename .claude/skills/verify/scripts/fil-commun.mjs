// Fil commun d'un run à 380 px de large, en clair puis en sombre : un job, un tour de l'assistant et un ticket de dev
// reçoivent leurs événements du faux agent-os. Hors `verify-all` : l'app doit tourner contre ce faux (SKILL.md § Faux
// agent-os), dont l'adresse se passe par la même variable : `AGENT_OS_URL=<adresse> just verify fil-commun`.

import { randomUUID } from "node:crypto"
import {
  BASE, blankPdf, checkedSignOut, cleanupStage, consoleErrors, consoleStep, fakeApi, interruptRuns, moveRun, one,
  openAdmin, overflows, play, purgeCrm, purgeDevProject, requireFakeAgentOs, runPrefix, scriptFake, seedDevProject,
  sendRunEvents, shown, sql, until,
} from "./_common.mjs"

const VIEWPORT = { width: 380, height: 800 }
const THEMES = ["light", "dark"]
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")

const prefix = runPrefix()
const projectId = `${prefix}-projet`
// Les fiches que les sessions lisent : leur nom se résout en base. La première de chaque thème porte aussi son job
const companies = Array.from({ length: 12 }, (_, index) => {
  const rank = String(index + 1).padStart(2, "0")
  return { id: randomUUID(), slug: `${prefix}-acme-${rank}`, name: `${prefix} Acme ${rank}` }
})
const cards = Object.fromEntries(THEMES.map((theme) => [theme, { id: randomUUID(), subproject: `alertes-${theme}/01-schema` }]))

const session = await openAdmin({ timeout: 60_000 })
const errors = []

// --- Événements du faux agent-os ---

const text = (value) => ({ kind: "text", text: value, starts_message: true })
const tool = (callId, name, phase, { target = null, label = null, agentId = null, isError = null } = {}) =>
  ({ kind: "tool", tool_call_id: callId, name, phase, is_error: isError, target, label, agent_id: agentId })
const call = (callId, name, { isError = false, ...detail } = {}) => [
  tool(callId, name, "started", detail),
  tool(callId, name, "finished", { ...detail, isError }),
]
const agent = (agentId, label, phase) => ({ kind: "agent", agent_id: agentId, label, phase, is_error: phase === "finished" ? false : null })
const company = (id) => ({ target: { kind: "entity", entity: "company", id } })
const file = (path) => ({ target: { kind: "path", path } })
const todo = {
  kind: "todo",
  tasks: [
    ["Lire les fiches", "completed"],
    ["Écrire la fiche", "in_progress"],
    ["Vérifier les liens", "pending"],
    ["Rendre compte", "pending"],
  ].map(([label, status]) => ({ label, status, started_at: status === "pending" ? null : new Date().toISOString(), finished_at: null })),
}
const capture = { kind: "image", attachment_id: randomUUID(), caption: "Écran des alertes après le changement", media_type: "image/png" }
const question = {
  kind: "question",
  questions: [{ question: "Quelle raison sociale garder ?", header: "Choix", options: [{ label: "Acme", description: "" }, { label: "Acme France", description: "" }], multi_select: false }],
}

// --- Fenêtre du fil ---

const panelOf = (page) => page.locator('[data-slot="floating-panel"]')
const viewportOf = (panel) => panel.locator('[data-slot="message-scroller-viewport"]')
const strip = (panel) => panel.locator('section[aria-label="Avancement"]')
const trigger = (panel, title) => panel.locator('[data-slot="trace-collapsible-trigger"]').filter({ hasText: title })
const ownerTurn = (panel, value) => panel.locator('[data-slot="message"][data-align="end"]').filter({ hasText: value })
// La saisie du fil : la carte d’un questionnaire a son propre champ
const promptField = (panel) => panel.locator('textarea[data-slot="input-group-control"]')
const sendButton = (panel) => panel.getByRole("button", { name: "Envoyer", exact: true })
const titles = async (panel) => (await panel.locator('[data-slot="trace-title"]').allTextContents()).join(" | ")

async function expectedRun(statement) {
  const runId = await until(() => one(statement))
  if (!runId) throw new Error("aucun run enregistré par l'app")
  return runId
}

// La fenêtre du fil défile chez elle : un débordement ne se verrait pas sur la page
const overflowing = async (page) =>
  (await overflows(page)) ||
  page.evaluate(() => {
    const panel = document.querySelector('[data-slot="floating-panel"]')
    const nodes = [panel, panel.querySelector('[data-slot="message-scroller-viewport"]')]
    return nodes.some((node) => node.scrollWidth > node.clientWidth)
  })

async function visit(page, path) {
  await page.goto(`${BASE}${path}`, { waitUntil: "load", timeout: 120_000 })
  // Hydratation avant le premier clic
  await page.waitForTimeout(1500)
}

async function attach(panel, name, mimeType, buffer) {
  await panel.locator('input[type="file"]').setInputFiles({ name, mimeType, buffer })
  await panel.locator('[data-slot="attachment"][data-state="done"]').filter({ hasText: name }).waitFor()
}

// Actions serveur parties de la page depuis l'appel : un envoi en est une
function actionsSent(page) {
  const sent = []
  page.on("request", (request) => request.method() === "POST" && request.headers()["next-action"] && sent.push(request.url()))
  return sent
}

// --- Parcours ---

async function jobThread(report, theme, page, launched) {
  const panel = panelOf(page)
  const check = (ok, label, detail) => report.check(ok, `job ${theme} : ${label}`, detail)
  const runOf = () =>
    `select "runId" from freelance."CrmJobRun" where "companyId" = '${launched.id}' order by "createdAt" desc limit 1`

  await visit(page, `/admin/entreprises/${launched.id}`)
  await page.getByRole("button", { name: /Pré-remplir/ }).first().click()
  const runId = await expectedRun(runOf())
  await panel.waitFor()
  const dark = await page.evaluate(() => document.documentElement.classList.contains("dark"))
  const width = Math.round((await panel.boundingBox()).width)
  check(dark === (theme === "dark") && width === VIEWPORT.width, "fenêtre du fil ouverte dans son thème", `${width} px`)

  const input = promptField(panel)
  await moveRun(runId, "running")
  await sendRunEvents(runId, text("Je lis les fiches."),
    ...companies.flatMap(({ id }, index) => call(`lu-${index}`, "mcp__crm__crm_fetch", company(id))),
    ...call("ecrit", "mcp__crm__crm_update", company(launched.id)),
    { kind: "entity", entity: "company", id: launched.id, action: "updated" })

  const group = trigger(panel, "12 fiches lues, 1 fiche écrite")
  check((await shown(group)) && (await group.getAttribute("aria-expanded")) === "false", "douze lectures et une écriture repliées sous leur résumé", await titles(panel))
  check((await strip(panel).count()) === 0, "aucun bandeau sans liste de tâches")

  await group.click()
  const lines = panel.locator('[data-slot="trace-collapsible-content"] [data-slot="trace-line"]')
  const expected = companies.map(({ name }) => `${name}entreprise, lue`)
  const read = await until(async () => {
    const found = (await lines.allTextContents()).map((line) => line.replace(/fait/, ""))
    return expected.every((line) => found.includes(line)) && found
  })
  check(Boolean(read) && read.length === 13, "chaque ligne porte le nom de sa fiche et son verbe", (await lines.allTextContents()).slice(0, 2).join(" | "))
  const link = panel.locator(`a[href*="${launched.id}"]`).filter({ hasText: launched.name }).filter({ hasText: "entreprise, modifiée" })
  check((await link.count()) === 1, "la fiche écrite porte son nom et un lien vers elle")
  check(!(await overflowing(page)), "aucun débordement horizontal, groupe déplié")
  await group.click()

  await sendRunEvents(runId, text("J'écris les fiches."),
    ...call("ecrit-2", "mcp__crm__crm_update", company(companies[2].id)),
    ...call("refus", "mcp__crm__crm_update", { ...company(companies[3].id), isError: true }))
  const failedGroup = trigger(panel, "1 fiche écrite, 1 en échec")
  check((await shown(failedGroup)) && (await failedGroup.getAttribute("aria-expanded")) === "true", "un groupe qui contient une erreur s'ouvre et la compte")

  await sendRunEvents(runId, todo, text(Array.from({ length: 6 }, (_, rank) => `Point d'étape ${rank + 1} : je compare les fiches lues.`).join("\n\n")))
  await strip(panel).waitFor()
  const stripText = await strip(panel).textContent()
  check(stripText.includes("Écrire la fiche") && stripText.includes("1 sur 4"), "le bandeau montre la tâche en cours et « 1 sur 4 »", stripText)
  const before = await strip(panel).boundingBox()
  const scrolled = await viewportOf(panel).evaluate((node) => {
    node.scrollTop = 0
    return node.scrollHeight > node.clientHeight
  })
  await page.waitForTimeout(400)
  const after = await strip(panel).boundingBox()
  check(scrolled && after?.y === before.y, "le bandeau reste en place quand le fil défile", `défilable : ${scrolled}`)
  await strip(panel).locator('[data-slot="trace-collapsible-trigger"]').click()
  const tasks = await until(async () => {
    const value = await strip(panel).locator('[data-slot="trace-collapsible-content"]').textContent().catch(() => "")
    return todo.tasks.every(({ label }) => value.includes(label)) && value
  })
  check(Boolean(tasks), "le bandeau se déplie sur les quatre tâches")
  await strip(panel).locator('[data-slot="trace-collapsible-trigger"]').click()

  const sent = actionsSent(page)
  await input.fill("Garde Acme")
  await input.press("Enter")
  await page.waitForTimeout(1500)
  const held = await shown(panel.getByText("Envoi à la prochaine question"), 1000)
  check(held && (await input.inputValue()) === "Garde Acme" && sent.length === 0 && (await panel.locator('[data-slot="bubble"]').count()) === 0 && (await sendButton(panel).isDisabled()),
    "pendant le travail, Entrée n'envoie rien : texte gardé, « Envoi à la prochaine question »", `${sent.length} envoi(s)`)

  await scriptFake({ events: { [runId]: [question] }, runs: { [runId]: { status: "waiting" } } })
  const open = await until(() => sendButton(panel).isEnabled())
  await page.waitForTimeout(1000)
  check(Boolean(open) && sent.length === 0 && (await input.inputValue()) === "Garde Acme", "la question ouvre l'envoi, rien ne part seul")

  await attach(panel, "capture-acme.png", "image/png", PNG)
  await sendButton(panel).click()
  const answer = ownerTurn(panel, "Garde Acme")
  check((await shown(answer)) && (await answer.textContent()).includes("capture-acme.png"), "la réponse est une bulle à droite, le nom de sa pièce dessous")
  check(Boolean(await until(async () => (await input.inputValue()) === "")), "le champ se vide après l'envoi")

  await visit(page, `/admin/entreprises/${launched.id}`)
  await page.getByRole("button", { name: /Pré-remplir : .*ouvrir le fil/ }).first().click()
  const replayed = await shown(ownerTurn(panel, "Garde Acme").getByRole("link", { name: "Ouvrir capture-acme.png" }))
  check(replayed, "au rechargement, la bulle et sa pièce sont toujours là, la pièce s'ouvre")

  await moveRun(runId, "done")
  const followUp = panel.getByPlaceholder("Demander une suite au job…")
  await followUp.fill("Ajoute le secteur")
  await attach(panel, "secteurs.pdf", "application/pdf", await blankPdf())
  await sendButton(panel).click()
  const next = await until(() => {
    const latest = one(runOf())
    return latest !== runId && latest
  })
  if (!next) throw new Error("la suite n'a pas enregistré son run")
  await moveRun(next, "running")
  await sendRunEvents(next, text("J'ajoute le secteur."))
  const followed = ownerTurn(panel, "Ajoute le secteur")
  check((await shown(followed)) && (await followed.textContent()).includes("secteurs.pdf") && (await shown(panel.getByText("J'ajoute le secteur."))) && (await panel.getByText("Suite demandée", { exact: true }).count()) === 0,
    "la suite montre sa bulle et son PDF puis le travail du nouveau run, sans séparateur")
  await moveRun(next, "done")
  check(!(await overflowing(page)), "aucun débordement horizontal en fin de fil")
}

async function assistantTurn(report, theme, page) {
  const panel = panelOf(page)
  const check = (ok, label, detail) => report.check(ok, `assistant ${theme} : ${label}`, detail)
  const message = `${prefix} Compare les fiches ${theme}`

  await visit(page, "/admin/leads")
  await page.getByRole("button", { name: "Assistant", exact: true }).click()
  const input = promptField(panel)
  await input.fill(message)
  await input.press("Enter")
  const runId = await expectedRun(`select "runId" from freelance."AssistantTurn" where message = '${message}'`)

  await moveRun(runId, "running")
  await sendRunEvents(runId, text("Je lis les deux fiches."),
    ...call("a-1", "mcp__crm__crm_fetch", company(companies[0].id)),
    ...call("a-2", "mcp__crm__crm_fetch", company(companies[1].id)), todo)
  await scriptFake({ events: { [runId]: [question] }, runs: { [runId]: { status: "waiting" } } })

  const group = trigger(panel, "2 fiches lues")
  await group.click()
  check((await shown(panel.getByText(companies[1].name, { exact: true }))) && (await shown(ownerTurn(panel, message))), "même bulle et mêmes étapes nommées que sur un job", await titles(panel))
  const stripText = await strip(panel).textContent()
  check(stripText.includes("Écrire la fiche") && stripText.includes("1 sur 4"), "même bandeau d'avancement", stripText)

  await input.fill("Garde Acme")
  await attach(panel, "capture-acme.png", "image/png", PNG)
  await sendButton(panel).click()
  check(await shown(ownerTurn(panel, "Garde Acme").getByRole("link", { name: "Ouvrir capture-acme.png" })), "la réponse à la question porte sa pièce")
  await sendRunEvents(runId, text("Je garde Acme."))
  await moveRun(runId, "done")
  const settled = await until(() => one(`select outcome from freelance."AssistantTurn" where "runId" = '${runId}'`) === "DONE")
  const reply = await shown(panel.getByText("Je garde Acme."))
  check(Boolean(settled) && reply && Boolean(await until(async () => (await strip(panel).count()) === 0)), "le tour réglé garde sa réponse, sans bandeau")
  check(!(await overflowing(page)), "aucun débordement horizontal")
}

async function devTicket(report, theme, page) {
  const panel = panelOf(page)
  const check = (ok, label, detail) => report.check(ok, `ticket ${theme} : ${label}`, detail)
  const card = cards[theme]
  const url = `/admin/dev/kanban?detail=${card.id}`

  await visit(page, url)
  await page.getByRole("button", { name: "Lancer", exact: true }).first().click()
  const confirm = page.locator('[role="alertdialog"]').getByRole("button", { name: /^Lancer/ })
  if (await shown(confirm, 3000)) await confirm.click()
  const runId = await expectedRun(`select "runId" from dev_tracking."DevCardRun" where "cardId" = '${card.id}'`)
  await visit(page, url)
  await page.getByRole("button", { name: /^Ouvrir le fil/ }).first().click()
  await panel.waitFor()

  const ref = `C-${one(`select number from dev_tracking."DevCard" where id = '${card.id}'`)}`
  const project = `${prefix} Agent de veille`
  const origin = await shown(panel.getByRole("link", { name: new RegExp(`Lancé depuis la carte ${ref} .*${project}`) }))
  const spec = panel.getByRole("link", { name: `alertes-${theme}/01-schema-design.md` })
  const specHref = (await shown(spec)) ? await spec.getAttribute("href") : null
  check(origin && specHref?.endsWith(`-agent-veille/blob/develop/docs/superpowers/specs/alertes-${theme}/01-schema-design.md`), "le fil s'ouvre sur sa carte d'origine et le lien de sa spec", specHref ?? "")

  await moveRun(runId, "running")
  await sendRunEvents(runId, text("Je lis le code."),
    ...call("d-1", "Read", file("src/lib/alertes.ts")),
    ...call("d-2", "Read", file("src/lib/envoi.ts")),
    ...call("d-3", "Edit", file("src/lib/envoi.ts")),
    ...call("d-4", "Bash", { label: "Lancer les tests ciblés" }),
    agent("ag-1", "Chercher les usages", "started"),
    ...call("d-5", "Grep", { agentId: "ag-1" }),
    ...call("d-6", "Read", { ...file("src/lib/format.ts"), agentId: "ag-1" }),
    agent("ag-1", "Chercher les usages", "finished"))

  const group = trigger(panel, "2 fichiers lus, 1 fichier modifié, 1 commande, 1 agent")
  check(await shown(group), "le groupe compte ses étapes par nature", await titles(panel))
  await group.click()
  const opened = await titles(panel)
  check(["src/lib/alertes.ts", "src/lib/envoi.ts", "Lancer les tests ciblés", "Chercher les usages"].every((title) => opened.includes(title)), "le chemin de chaque fichier, le libellé de la commande et la ligne du sous-agent", opened)
  const subAgent = trigger(panel, "Chercher les usages")
  const folded = await subAgent.getAttribute("aria-expanded")
  await subAgent.click()
  const nested = await shown(panel.getByText("Recherche dans les fichiers", { exact: true }))
  check(folded === "false" && nested && (await titles(panel)).includes("src/lib/format.ts"), "la ligne du sous-agent se déplie sur ses propres étapes")
  check(!(await overflowing(page)), "aucun débordement horizontal, sous-agent déplié")
  await group.click()

  await scriptFake({ events: { [runId]: [capture, question] }, runs: { [runId]: { status: "waiting" } } })
  const image = panel.getByRole("img", { name: capture.caption })
  const asked = panel.getByText(question.questions[0].question)
  const loaded = (await shown(image)) && (await shown(asked)) && (await until(() => image.evaluate((node) => node.naturalWidth > 0)))
  const [above, below] = [await image.boundingBox(), await asked.first().boundingBox()]
  check(Boolean(loaded) && above.y + above.height <= below.y, "la capture et sa légende précèdent la question", `${Math.round(above?.y)} puis ${Math.round(below?.y)}`)

  await panel.getByRole("button", { name: "Fermer", exact: true }).click()
  await panel.waitFor({ state: "detached" })
  const address = page.url()
  await page.getByRole("button", { name: /^Runs en cours/ }).click()
  const runsPanel = page.locator('[data-slot="popover-content"]')
  const row = runsPanel.getByRole("button", { name: /Implémentation/ }).filter({ hasText: `${ref} · ${project}` }).filter({ hasText: "En attente" })
  const listed = await shown(row)
  check(listed, "le panneau des runs nomme son type, sa carte et son état", (await runsPanel.innerText()).replace(/\s+/g, " ").slice(0, 200))
  await row.click()
  check((await shown(asked)) && !(await runsPanel.isVisible()) && page.url() === address, "un clic y ouvre le fil, sans changer de page")

  // Le run a avancé entre-temps : la réponse est refusée et le fil se relit
  const reads = []
  page.on("request", (request) => request.url().includes(`/admin/api/runs/${runId}/events`) && reads.push(request.url()))
  const answerQuestion = async () => {
    await panel.getByRole("radio", { name: "Acme", exact: true }).click()
    await panel.getByRole("button", { name: "Répondre", exact: true }).click()
  }
  await scriptFake({ "POST /runs/{id}/answer": { status: 409 } })
  await answerQuestion()
  const refused = await shown(page.locator('[data-sonner-toast][data-type="error"]'))
  check(refused && Boolean(await until(() => reads.length > 0)), "une réponse arrivée trop tard est refusée et recharge le fil", `${reads.length} relecture(s)`)
  await scriptFake({})
  await asked.first().waitFor()
  await answerQuestion()
  const answered = await until(async () => (await fakeApi(`/runs/${runId}`)).question === null)
  check(Boolean(answered), "rétabli, la même réponse passe")
  await moveRun(runId, "running")

  await sendRunEvents(runId, text("Je relance la suite."),
    tool("d-7", "Bash", "started", { label: "Lancer toute la suite" }),
    agent("ag-2", "Relire le diff", "started"))
  const running = panel.locator('[data-slot="trace-line"][data-status="running"]')
  check(Boolean(await until(async () => (await running.count()) === 2)), "la commande et le sous-agent en cours brillent")

  await moveRun(runId, "failed", { failure_reason: "push_failed" })
  const stopped = trigger(panel, "2 étapes arrêtées")
  await stopped.click()
  const cut = panel.locator('[data-slot="trace-line"]').filter({ hasText: /Lancer toute la suite|Relire le diff/ })
  const states = await cut.evaluateAll((nodes) => nodes.map((node) => `${node.dataset.status} ${node.querySelector(".sr-only")?.textContent}`))
  check((await running.count()) === 0 && states.length === 2 && states.every((state) => state === "pending arrêté"), "à l'échec, leurs lignes cessent de briller et passent à l'état arrêté", states.join(" | "))
  const statusLine = await shown(panel.getByText("relancez ou abandonnez depuis la carte"))
  check(statusLine && (await promptField(panel).count()) === 0, "la ligne d'état reste celle d'un run de dev, sans saisie")
}

async function settleRuns() {
  const rows = sql(`
    select "runId" from freelance."CrmJobRun" where "companyId" in (select id from freelance."Company" where slug like '${prefix}%')
    union all select "runId" from dev_tracking."DevCardRun" where "cardId" in (select id from dev_tracking."DevCard" where "projectId" = '${projectId}')
    union all select "runId" from freelance."AssistantTurn" where message like '${prefix}%'
  `)
  await interruptRuns(rows.split("\n").filter(Boolean))
}

await play(
  "fil-commun",
  [
    ["app contre le faux agent-os", () => requireFakeAgentOs(session.context)],
    ["préparation", async (report) => {
      sql(`insert into freelance."Company" (id, name, slug, "updatedAt")
        values ${companies.map(({ id, name, slug }) => `('${id}', '${name}', '${slug}', now())`).join(", ")}`)
      seedDevProject({ id: projectId, name: `${prefix} Agent de veille`, repo: `acme/${prefix}-agent-veille` })
      sql(`insert into dev_tracking."DevCard" (id, "projectId", title, type, priority, status, origin, subproject, "updatedAt")
        values ${THEMES.map((theme) => `('${cards[theme].id}', '${projectId}', '${prefix} Alertes ${theme}', 'FEATURE', 'HAUTE', 'PRET', 'ADMIN', '${cards[theme].subproject}', now())`).join(", ")}`)
      report.check(true, "douze entreprises, un projet et ses cartes semés")
    }],
    ...THEMES.map((theme, index) => [
      `thème ${theme}`,
      async (report) => {
        const page = await session.context.newPage()
        const pageErrors = consoleErrors(page)
        await page.setViewportSize(VIEWPORT)
        await page.emulateMedia({ colorScheme: theme })
        await page.addInitScript((value) => localStorage.setItem("theme", value), theme)
        try {
          await jobThread(report, theme, page, companies[index])
          await assistantTurn(report, theme, page)
          await devTicket(report, theme, page)
        } finally {
          errors.push(...pageErrors)
          await page.close()
        }
      },
    ]),
    consoleStep(errors),
  ],
  async (report) => {
    const stage = cleanupStage(report)
    await stage("runs du faux agent-os", settleRuns)
    await stage("données", () => {
      sql(`delete from freelance."AssistantConversation" where id in (select "conversationId" from freelance."AssistantTurn" where message like '${prefix}%')`)
      const project = purgeDevProject(projectId)
      purgeCrm(prefix)
      const left = one(`select (select count(*) from freelance."Company" where slug like '${prefix}%')
        + (select count(*) from freelance."AssistantTurn" where message like '${prefix}%')`)
      report.check(project === "0 0" && left === "0", "nettoyage : ni entreprise, ni tour, ni carte, ni projet restant", `${left} ${project}`)
    })
    await stage("déconnexion", () => checkedSignOut(report, session))
  },
)
