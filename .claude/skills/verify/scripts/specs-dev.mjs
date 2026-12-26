// Parcours d'une session de specs contre le faux agent-os. « Specs & docs » : un dépôt sans BRAINSTORM ne propose
// qu'une nouvelle feature, au nom obligatoire ; un découpage part avec sa consigne, un PDF et une adresse (un `.docx`
// reste à quai), ouvre sa page, prend la tête de la liste et sa ligne y ramène. Une session dont l'échange est purgé
// garde sa consigne, ses sources et son résultat ; un message à une session en échec la relance. Depuis une carte sans spec :
// « Rédiger la spec » ouvre la spec rapide préremplie, on reste sur la carte, qui montre la session à la place du
// bouton. La spec rapide finie va à cette carte. Sur sa page, le découpage pose ses questions, puis deux cartes en
// « Backlog » ; une retouche n'en ajoute qu'une ; le merge de sa pull request les passe « Prêt » et ferme la saisie.
// Hors `verify-all` : l'app doit tourner contre le faux (SKILL.md § Faux agent-os) : `AGENT_OS_URL=<adresse> just
// verify specs-dev [dossier des captures]`. Projets, carte et session d'avant semés en SQL, tout porte le préfixe
// du passage.

import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import {
  BASE, blankPdf, checkedSignOut, cleanupStage, consoleStep, factTexts, fakeApi, flat, interruptRuns, moveRun, one,
  openAdmin, overflows, play, producedSpec, purgeDevProject, requireFakeAgentOs, runPrefix, runsOf, seedDevCard,
  seedDevProject, sendRunEvents, shown, sql,
} from "./_common.mjs"
import { sendPullRequestEvent } from "./_github-event.mjs"

const { positionals } = parseArgs({ allowPositionals: true, strict: true })
const [captures] = positionals
if (captures) mkdirSync(captures, { recursive: true })

const SIZES = [{ width: 1280, height: 900 }, { width: 390, height: 844 }]
const SPECS = "/admin/dev/specs"
const CARDS = "/admin/dev/kanban"

const prefix = runPrefix()
// Le faux ignore le préfixe : ce dépôt porte la BRAINSTORM de `acme/agent-veille`, sans toucher au projet semé par `db-seed`
const listed = { id: `${prefix}-projet`, name: `${prefix} Agent de veille`, repo: `acme/${prefix}-agent-veille` }
// Le faux n'a pas de BRAINSTORM pour ce dépôt
const bare = { id: `${prefix}-projet-nu`, name: `${prefix} Assistant de facturation`, repo: "acme/assistant-facturation" }
const projects = [listed, bare]
const card = {
  id: `${prefix}-carte`,
  title: `${prefix} Alerte envoyée deux fois`,
  notes: "Une même alerte part deux fois.\nConstaté sur le canal e-mail.",
}
const purged = {
  id: `${prefix}-ancienne`,
  instructions: "Compléter le document avec la collecte.",
  source: "notes-collecte.pdf",
}
const typed = "Découper les alertes par canal,\nsans les réglages."
const url = "https://docs.example.com/alertes"
const sent = `${typed}\n\nSources :\n- ${url}`

const session = await openAdmin({ timeout: 60_000 })
const { page, errors, screens } = session
const { main } = screens
const uploads = []
page.on("request", (request) => {
  if (request.method() === "POST" && new URL(request.url()).pathname === "/admin/api/attachments") uploads.push(request)
})

const newSession = () => screens.titledDialog("Nouvelle session")
const field = (form, name) => form.getByRole("combobox", { name, exact: true })
const instructions = (form) => form.getByRole("textbox", { name: "Consigne", exact: true })
const launch = (form) => form.getByRole("button", { name: "Lancer la session" }).click()
const stored = (column, type) =>
  one(`select ${column} from dev_tracking."DevSpecSession" where "projectId" = '${listed.id}' and type = '${type}' order by "runCreatedAt" desc limit 1`)
const sessionCount = () =>
  one(`select count(*) from dev_tracking."DevSpecSession" where "projectId" in ('${listed.id}', '${bare.id}')`)
const running = async () => Number(/^En cours\s*(\d+)/.exec((await factTexts(page)).find((text) => text.startsWith("En cours")) ?? "")?.[1])

// Les lignes du projet du passage, dans l'ordre de la liste
async function projectRows() {
  const rows = (await screens.rows().allInnerTexts()).map(flat)
  return rows.filter((row) => row.includes(listed.name))
}

const spec = (...parts) => producedSpec("alertes", ...parts)
const finish = (runId, number, ...produced_specs) =>
  moveRun(runId, "done", { pr_url: `https://github.com/${listed.repo}/pull/${number}`, produced_specs })
const placedCards = () =>
  sql(`select concat_ws(' ', status, subproject, substring(notes from 'Dépend de : .*')) from dev_tracking."DevCard"
    where "projectId" = '${listed.id}' and id <> '${card.id}' order by subproject`).trim().split("\n").filter(Boolean)
const schema = spec("01", "schema", "Schéma des alertes")
const view = spec("02", "ecran", "Écran des alertes", ["01"])
const digest = spec("03", "resume", "E-mail de résumé", ["01"])

async function openNewSession() {
  await page.getByRole("button", { name: "Nouvelle session" }).filter({ visible: true }).click()
  const form = newSession()
  await form.waitFor()
  return form
}

async function featureOptions(form) {
  await field(form, "Feature").click()
  await page.getByRole("option").first().waitFor()
  const offered = (await page.getByRole("option").allInnerTexts()).map(flat)
  await page.keyboard.press("Escape")
  await page.getByRole("option").first().waitFor({ state: "detached" })
  return offered
}

// Une modale défile dans son corps : haut puis bas, quand il déborde
async function shootDialog(name, width, dialog) {
  const body = dialog.locator('[data-slot="dialog-body"], [data-slot="dialog-content"] .overflow-y-auto').first()
  const scrollable = (await body.count()) > 0 && (await body.evaluate((node) => node.scrollHeight > node.clientHeight))
  for (const [part, top] of scrollable ? [["haut", 0], ["bas", 100_000]] : [["entier", 0]]) {
    if (scrollable) await body.evaluate((node, value) => (node.scrollTop = value), top)
    await page.screenshot({ path: join(captures, `${width}-${name}-${part}.png`), animations: "disabled" })
  }
}

async function shoot(report, name, dialog) {
  if (!captures) return
  await screens.toasts().first().waitFor({ state: "detached" })
  for (const size of SIZES) {
    await page.setViewportSize(size)
    await page.waitForTimeout(600)
    const wide = dialog
      ? await dialog.evaluate((node) => [node, ...node.querySelectorAll('[data-slot="dialog-body"]')].some((part) => part.scrollWidth > part.clientWidth))
      : await overflows(page)
    report.check(!wide, `${name} à ${size.width} px : aucun débordement horizontal`)
    if (dialog) await shootDialog(name, size.width, dialog)
    else await page.screenshot({ path: join(captures, `${size.width}-${name}.png`), fullPage: true, animations: "disabled" })
  }
  await page.setViewportSize(SIZES[0])
  await page.waitForTimeout(600)
}

await play(
  "specs-dev",
  [
    ["app contre le faux agent-os", () => requireFakeAgentOs(session.context)],
    ["préparation", async (report) => {
      for (const project of projects) seedDevProject(project)
      // Une session d'hier : la nouvelle doit passer devant elle
      sql(`insert into dev_tracking."DevSpecSession" (id, "projectId", type, feature, "newFeature", document, instructions, "sourceNames", "runId", status, "runCreatedAt", "runUpdatedAt", "updatedAt")
          values ('${purged.id}', '${listed.id}', 'DOCUMENT', 'Résumé du matin', false, 'ARCHITECTURE', '${purged.instructions}', '{${purged.source}}', '${prefix}-run-ancien', 'DONE', now() - interval '1 day', now() - interval '1 day', now() - interval '1 day');`)
      seedDevCard({ ...card, projectId: listed.id, priority: "HAUTE", status: "BACKLOG" })
      report.check(sessionCount() === "1", "deux projets, une session d'hier et une carte sans spec semés", listed.name)
    }],
    ["écran depuis le menu", async (report) => {
      await screens.openForm(CARDS)
      await page.getByRole("link", { name: "Specs & docs", exact: true }).click()
      await page.waitForURL(`${BASE}${SPECS}`)
      await screens.rows().first().waitFor()
      await page.waitForTimeout(1500)
      const titled = await shown(main().getByRole("heading", { name: "Specs & docs" }))
      const rows = await projectRows()
      report.check(titled && rows.length === 1 && rows[0].includes("ARCHITECTURE.md"), "« Specs & docs » liste la session d'hier avec son projet", rows.join(" / "))
    }],
    ["session dont l'échange est purgé", async (report) => {
      await screens.goto(`${SPECS}/${purged.id}`)
      const told = await shown(main().getByText("L'échange n'est gardé que 30 jours."))
      const text = flat(await main().innerText())
      const inputs = await main().getByRole("textbox").count()
      report.check(
        told && text.includes(purged.instructions) && text.includes(purged.source) && text.includes("Résultat") && inputs === 0,
        "sa page garde la consigne, les sources et le résultat, dit l'échange purgé, sans saisie",
        text.slice(0, 220),
      )
      await screens.openList(SPECS)
    }],
    ["projet sans BRAINSTORM", async (report) => {
      const form = await openNewSession()
      await screens.choose(form, "Projet", bare.name)
      const name = form.getByRole("textbox", { name: "Nom de la feature", exact: true })
      const asked = await shown(name)
      const offered = await featureOptions(form)
      const chosen = flat(await field(form, "Feature").innerText())
      report.check(
        asked && offered.length === 1 && offered[0] === "Nouvelle feature" && chosen === "Nouvelle feature",
        "seule « Nouvelle feature » est proposée, déjà choisie avec son nom demandé",
        `${offered.join(" | ")} ; choisie : ${chosen}`,
      )
      await launch(form)
      const refused = await shown(form.getByText("Indiquez la feature", { exact: true }))
      const runs = await runsOf(bare.repo)
      report.check(refused && sessionCount() === "1" && runs.length === 0, "sans nom, le lancement se refuse sous le champ, rien ne part", `${runs.length} run(s)`)
      await form.getByRole("button", { name: "Annuler" }).click()
      await form.waitFor({ state: "hidden" })
    }],
    ["découpage : formulaire rempli", async (report) => {
      const form = await openNewSession()
      await screens.choose(form, "Session", "Découper une feature")
      await screens.choose(form, "Projet", listed.name)
      const preset = await shown(field(form, "Feature").getByText("Collecte des sources"))
      const offered = await featureOptions(form)
      report.check(
        preset && offered.join(" | ") === "Collecte des sources | Résumé du matin | Alertes | Nouvelle feature",
        "features de la BRAINSTORM, la première sans carte présélectionnée",
        offered.join(" | "),
      )
      await screens.choose(form, "Feature", "Alertes")
      await instructions(form).fill(typed)
      const address = form.getByRole("textbox", { name: "Ajouter une URL", exact: true })
      await address.fill(url)
      await address.press("Enter")
      await form.locator('input[type="file"]').setInputFiles([
        { name: "cadrage-alertes.pdf", mimeType: "application/pdf", buffer: await blankPdf() },
        { name: "notes-alertes.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: Buffer.from("fictif") },
      ])
      const pieces = form.locator('[data-slot="attachment"]')
      await form.locator('[data-slot="attachment"][data-state="done"]').filter({ hasText: "cadrage-alertes.pdf" }).waitFor()
      const rejected = flat(await pieces.filter({ hasText: "notes-alertes.docx" }).innerText())
      report.check(rejected.includes("Format non pris en charge") && uploads.length === 1, "le `.docx` est marqué « Format non pris en charge » et n'est pas envoyé", `${rejected} ; ${uploads.length} envoi(s)`)
      const counter = `${Array.from(sent).length} / 1500`
      report.check((await pieces.count()) === 3 && (await shown(form.getByText(counter))), "trois sources en liste, le compteur porte sur la consigne et l'adresse", counter)
      await shoot(report, "formulaire", form)
    }],
    ["découpage : lancement", async (report) => {
      const before = await running()
      const form = newSession()
      await launch(form)
      await screens.toasts().filter({ hasText: "Session lancée" }).first().waitFor()
      await form.waitFor({ state: "hidden" })
      const runs = await runsOf(listed.repo)
      const request = runs[0]?.request
      report.check(
        runs.length === 1 && request.type === "specs" && request.feature === "Alertes" && request.new_feature === false,
        "agent-os reçoit un découpage de la feature « Alertes »",
        JSON.stringify(request),
      )
      // Le faux refuse une pièce qu'il ne tient pas : sa présence dans le run vaut réception
      report.check(request?.sources?.length === 1, "avec la seule pièce déposée, le PDF", JSON.stringify(request?.sources))
      report.check(request?.instructions === sent, "et la consigne suivie de « Sources : » et de l'adresse", JSON.stringify(request?.instructions))
      const saved = stored(`concat_ws(' ; ', "runId", array_to_string("sourceNames", ', '))`, "DECOUPAGE")
      report.check(saved === `${runs[0]?.id} ; cadrage-alertes.pdf, ${url}`, "la session enregistre son run et le nom de ses sources", saved)
      await page.waitForURL(`${BASE}${SPECS}/${stored("id", "DECOUPAGE")}`)
      report.check(await shown(main().getByRole("heading", { name: "Alertes" })), "lancée depuis « Specs & docs », sa page s'ouvre")
      // Retour sans rechargement : la liste se relit d'elle-même
      await page.goBack()
      await page.waitForURL(`${BASE}${SPECS}`)
      await screens.rows().filter({ hasText: "En file" }).first().waitFor()
      const rows = await projectRows()
      const first = flat(await screens.rows().first().innerText())
      report.check(
        rows.length === 2 && rows[0] === first && first.includes("Alertes") && first.includes("Découpage") && first.includes("En file") && rows[1].includes("ARCHITECTURE.md"),
        "la session est en tête de la liste, « En file », sans recharger",
        rows.join(" / "),
      )
      const after = await running()
      report.check(after === before + 1, "l'indicateur « En cours » la compte", `${before} puis ${after}`)
      await shoot(report, "liste")
    }],
    ["page de la session", async (report) => {
      const [run] = await runsOf(listed.repo)
      await page.getByRole("row", { name: "Ouvrir la page : Découpage · Alertes" }).filter({ hasText: "En file" }).click()
      await page.waitForURL(`${BASE}${SPECS}/${stored("id", "DECOUPAGE")}`)
      const queued = await shown(main().getByText("En file : elle démarre dès qu'une place se libère"))
      const opened = flat(await main().innerText())
      report.check(queued && opened.includes(`Alertes En file Découpage · ${listed.name}`), "un clic mène à sa page : titre, type, projet et ligne de file", opened.slice(0, 160))
      const note = "Je lis la BRAINSTORM du dépôt."
      await moveRun(run.id, "running")
      await sendRunEvents(run.id, { kind: "text", text: note, starts_message: true })
      report.check(await shown(main().getByText(note)), "la page montre ce que la session écrit")
      await shoot(report, "session")
    }],
    ["message à une session en échec", async (report) => {
      const [run] = await runsOf(listed.repo)
      await moveRun(run.id, "failed", { failure_reason: "timeout" })
      const prompt = main().getByRole("textbox", { name: "Répondre ou préciser…" })
      const asked = "Repars de la BRAINSTORM seule"
      await prompt.fill(asked)
      await prompt.press("Enter")
      await screens.toasts().filter({ hasText: "Message envoyé" }).first().waitFor()
      const joined = await shown(main().getByText(asked))
      const { status } = await fakeApi(`/runs/${run.id}`)
      report.check(joined && status === "queued" && stored(`"runId"`, "DECOUPAGE") === run.id, "le message rejoint l'échange, le même run repart", status)
      await moveRun(run.id, "running")
      report.check(await shown(main().getByText("Le run travaille…")), "la page suit le run reparti")
    }],
    ["carte : « Rédiger la spec » préremplie", async (report) => {
      await screens.goto(`${CARDS}?detail=${card.id}`)
      const sheet = screens.titledDialog(card.title)
      await sheet.waitFor()
      await page.waitForTimeout(1500)
      const launchers = await sheet.getByRole("button", { name: "Lancer", exact: true }).count()
      report.check(launchers === 0, "la fiche d'une carte sans spec ne propose pas « Lancer »", `${launchers} bouton`)
      await sheet.getByRole("button", { name: "Rédiger la spec" }).click()
      const form = newSession()
      await form.waitFor()
      await field(form, "Feature").getByText("Choisir une feature").waitFor()
      const values = [
        flat(await field(form, "Session").innerText()),
        flat(await field(form, "Projet").innerText()),
        await form.getByRole("textbox", { name: "Titre", exact: true }).inputValue(),
        await instructions(form).inputValue(),
      ]
      report.check(
        values[0] === "Spec rapide" && values[1].includes(listed.name) && values[2] === card.title && values[3] === card.notes,
        "spec rapide, projet, titre et notes de la carte déjà remplis, feature à choisir",
        JSON.stringify(values),
      )
      await launch(form)
      const refused = await shown(form.getByText("Indiquez la feature", { exact: true }))
      report.check(refused && (await runsOf(listed.repo)).length === 1, "sans feature, le lancement se refuse sous le champ")
      await screens.choose(form, "Feature", "Alertes")
      await launch(form)
      await screens.toasts().filter({ hasText: "Session lancée" }).first().waitFor()
      await form.waitFor({ state: "hidden" })
      await page.waitForTimeout(1500)
      report.check(new URL(page.url()).pathname === CARDS, "lancée depuis une carte, la session laisse sur elle", page.url().replace(BASE, ""))
    }],
    ["carte : la session à la place du bouton", async (report) => {
      const [run] = (await runsOf(listed.repo)).filter(({ request }) => request.type === "quick_spec")
      report.check(
        run?.request.feature === "Alertes" && run.request.instructions === card.notes && run.card_id === null,
        "agent-os reçoit la spec rapide, ses notes en consigne et aucune carte",
        JSON.stringify(run?.request),
      )
      const linked = stored(`"cardId"`, "SPEC_RAPIDE")
      report.check(linked === card.id, "l'app garde la carte d'origine de la session", linked)
      const sheet = screens.titledDialog(card.title)
      await sheet.waitFor()
      const link = sheet.getByRole("link", { name: card.title })
      const row = await shown(link)
      const href = row ? await link.getAttribute("href") : null
      report.check(href === `${SPECS}/${stored("id", "SPEC_RAPIDE")}`, "la ligne « Session » mène à la page de la session", href ?? "")
      const text = flat(await sheet.innerText())
      const button = await sheet.getByRole("button", { name: "Rédiger la spec" }).count()
      report.check(row && text.includes("Session") && text.includes("En file") && button === 0, "la fiche montre sa ligne « Session » et plus le bouton, sans recharger", text.slice(0, 200))
      await shoot(report, "carte", sheet)
      await link.click()
      await page.waitForURL(`${BASE}${href}`)
      await main().getByRole("heading", { name: card.title }).waitFor()
      const closed = await sheet.waitFor({ state: "hidden", timeout: 5_000 }).then(() => true, () => false)
      report.check(closed, "un clic y mène, la fiche se ferme")
      await page.goBack()
      report.check(await shown(sheet), "le retour du navigateur la rouvre")
      await page.keyboard.press("Escape")
      await sheet.waitFor({ state: "hidden" })
    }],
    ["panneau des runs : ouvrir une session", async (report) => {
      await page.getByRole("button", { name: /^Runs en cours/ }).click()
      const panel = page.locator('[data-slot="popover-content"]')
      await panel.getByRole("button", { name: /Découpage/ }).filter({ hasText: listed.name }).click()
      await page.waitForURL(`${BASE}${SPECS}/${stored("id", "DECOUPAGE")}`)
      const opened = await shown(main().getByRole("heading", { name: "Alertes" }))
      report.check(opened && !(await panel.isVisible()), "une session s'ouvre sur sa page, le panneau se ferme")
    }],
    ["spec rapide : la spec va à sa carte", async (report) => {
      const [run] = (await runsOf(listed.repo)).filter(({ request }) => request.type === "quick_spec")
      await finish(run.id, 7, spec("09", "alerte-double", "Alerte en double"))
      await screens.goto(`${CARDS}?detail=${card.id}`)
      const sheet = screens.titledDialog(card.title)
      const blocked = await shown(sheet.getByText("Spec pas encore mergée."))
      const launchers = await sheet.getByRole("button", { name: "Lancer", exact: true }).count()
      const reference = one(`select subproject from dev_tracking."DevCard" where id = '${card.id}'`)
      const href = await sheet.getByRole("link", { name: /^09-alerte-double-design\.md/ }).getAttribute("href")
      report.check(
        reference === "alertes/09-alerte-double" && placedCards().length === 0 && href?.endsWith("/pull/7"),
        "la carte d'origine reçoit la spec, aucune autre n'est créée, son lien mène à la pull request",
        `${reference} ; ${href}`,
      )
      report.check(blocked && launchers === 0, "la fiche dit « Spec pas encore mergée. » sans « Lancer »")
      await shoot(report, "carte-spec", sheet)
    }],
    ["découpage : questions puis cartes", async (report) => {
      const runId = stored(`"runId"`, "DECOUPAGE")
      await screens.goto(`${SPECS}/${stored("id", "DECOUPAGE")}`)
      await main().getByText("Le run travaille…").waitFor()
      await sendRunEvents(runId, { kind: "question", questions: [
        { question: "Deux ou trois sub-projects ?", header: "Découpage", multi_select: false, options: [{ label: "Deux", description: "" }, { label: "Trois", description: "" }] },
        { question: "Quels canaux ?", header: "Canaux", multi_select: true, options: [{ label: "E-mail", description: "" }, { label: "Telegram", description: "" }] },
      ] })
      await moveRun(runId, "waiting")
      await main().getByRole("radio", { name: "Deux" }).click()
      await main().getByRole("button", { name: "Suivant" }).click()
      await main().getByRole("checkbox", { name: "Telegram" }).click()
      await main().getByRole("button", { name: "Répondre", exact: true }).click()
      await screens.toasts().filter({ hasText: "Réponse envoyée" }).first().waitFor()
      const kept = flat(await main().innerText())
      report.check(/sub-projects \? Deux/.test(kept) && /canaux \? Telegram/.test(kept), "l'échange garde chaque question et sa réponse")
      await moveRun(runId, "running")
      await finish(runId, 191, schema, view)
      const result = (await shown(main().getByText("PR #191 ouverte"))) && (await shown(main().getByText("2 cartes en Backlog")))
      const placed = placedCards().join(" | ")
      report.check(
        result && placed === "BACKLOG alertes/01-schema | BACKLOG alertes/02-ecran Dépend de : 01",
        "« Résultat » montre la pull request et deux cartes en Backlog, la seconde dépendant de la première",
        placed,
      )
    }],
    ["découpage : retouche", async (report) => {
      const prompt = main().getByRole("textbox", { name: "Demander une retouche…" })
      const asked = "Ajoute une spec pour l'e-mail de résumé"
      await prompt.fill(asked)
      await prompt.press("Enter")
      await screens.toasts().filter({ hasText: "Message envoyé" }).first().waitFor()
      const joined = await shown(main().getByText(asked))
      const runId = stored(`"runId"`, "DECOUPAGE")
      const { parent_run_id: parent } = await fakeApi(`/runs/${runId}`)
      report.check(joined && parent !== null, "le message rejoint l'échange, un nouveau run reprend la session")
      await moveRun(runId, "running")
      await finish(runId, 191, schema, view, digest)
      const counted = await shown(main().getByText("3 cartes en Backlog"))
      const placed = placedCards()
      report.check(counted && placed.length === 3 && placed[2].includes("alertes/03-resume"), "une seule carte de plus est posée", placed.join(" | "))
      await shoot(report, "session-terminee")
    }],
    ["découpage : merge", async (report) => {
      const status = await sendPullRequestEvent({ repo: listed.repo, branch: "docs/specs-alertes", number: 191, action: "closed", merged: true })
      await screens.goto(`${SPECS}/${stored("id", "DECOUPAGE")}`)
      const ready = (await shown(main().getByText("PR #191 mergée"))) && (await shown(main().getByText("3 cartes en Prêt")))
      report.check(status === 204 && ready, "au merge, ses trois cartes passent « Prêt »", placedCards().join(" | "))
      const closed = await shown(main().getByText("La pull request est close : lancez une nouvelle session."))
      report.check(closed && (await main().getByRole("textbox").count()) === 0, "la saisie se ferme avec sa raison")
      await screens.goto(SPECS)
      await screens.rows().first().waitFor()
      const rows = await projectRows()
      report.check(
        rows.some((row) => row.includes("PR #191") && row.includes("3 cartes")) && rows.some((row) => row.includes("PR #7")),
        "la liste montre le résultat de chaque session : sa pull request et ses cartes",
        rows.join(" / "),
      )
      await shoot(report, "liste-resultats")
    }],
    consoleStep(errors),
  ],
  async (report) => {
    const stage = cleanupStage(report)
    // Plus aucune lecture des runs pendant que les données partent
    await stage("page", () => page.goto(`${BASE}/api/health`))
    await stage("runs du faux agent-os", async () => interruptRuns((await runsOf(listed.repo)).map(({ id }) => id)))
    await stage("données", () => {
      const left = projects.map(({ id }) => purgeDevProject(id))
      report.check(left.every((counts) => counts === "0 0") && sessionCount() === "0", "nettoyage : ni carte, ni projet, ni session restant", `${left.join(" | ")} ; ${sessionCount()} session(s)`)
    })
    await stage("déconnexion", () => checkedSignOut(report, session))
  },
)
