// Avancement d'un projet contre le faux agent-os. Sa page compte les features lues dans son dépôt, la fiche d'une
// feature liste ses sub-projects, « Découper » ouvre la page de la session, dont la pull request ouverte retient un
// second découpage. Au merge reçu par le webhook, ses specs arrivent puis un sub-project passe « Livré », sur la page
// comme dans la liste des projets. agent-os injoignable, les features se disent indisponibles sur un dépôt jamais lu.
// Hors `verify-all` : l'app doit tourner contre le faux (SKILL.md § Faux agent-os) : `AGENT_OS_URL=<adresse> just
// verify features-projet`, avec le secret du webhook. Projets et carte semés en SQL sous le préfixe du passage, chaque
// dépôt neuf pour qu'aucune lecture gardée d'un passage précédent ne le serve.

import {
  BASE, checkedSignOut, cleanupStage, consoleStep, factTexts, flat, interruptRuns, moveRun, one, openAdmin, play,
  producedSpec, purgeDevProject, requireFakeAgentOs, runPrefix, runsOf, scriptFake, seedDevCard, seedDevProject, shown,
  sql,
} from "./_common.mjs"
import { sendPullRequestEvent } from "./_github-event.mjs"

const LIST = "/admin/dev/projets"
const SPECS = "/admin/dev/specs"

const prefix = runPrefix()
// Le faux ignore le préfixe d'un dépôt : les deux lisent la BRAINSTORM d'`acme/agent-veille`
const listed = { id: `${prefix}-projet`, name: `${prefix} Agent de veille`, repo: `acme/${prefix}-agent-veille` }
// Semé au moment de la panne : la liste l'aurait sinon déjà lu
const mute = { id: `${prefix}-projet-muet`, name: `${prefix} Veille muette`, repo: `acme/${runPrefix()}-agent-veille` }
const card = { id: `${prefix}-carte`, title: `${prefix} Envoi des alertes`, subproject: "alertes/02-envoi-des-alertes" }
const UNREADABLE = "Features indisponibles pour le moment."

const session = await openAdmin({ timeout: 60_000 })
const { page, errors, screens } = session
const { dialog, main } = screens

const featuresCard = () =>
  main().locator('[data-slot="card"]').filter({ hasText: "Lues dans la BRAINSTORM" }).filter({ visible: true }).last()
const newSession = () => screens.titledDialog("Nouvelle session")
// Les en-têtes de groupe sont mis en capitales par le style
const featureRows = async () => (await featuresCard().locator("tbody tr").allInnerTexts()).map((row) => flat(row).toLowerCase())
const rowSays = (rows, ...parts) => rows.some((row) => parts.every((part) => row.includes(part.toLowerCase())))
const cardRows = () =>
  sql(`select status || ' ' || subproject from dev_tracking."DevCard" where "projectId" = '${listed.id}' order by subproject`)
    .split("\n")
    .join(" | ")
const splitSession = (column) =>
  one(`select ${column} from dev_tracking."DevSpecSession" where "projectId" = '${listed.id}' and type = 'DECOUPAGE'`)
const merged = (branch, number) =>
  sendPullRequestEvent({ repo: listed.repo, branch, number, action: "closed", merged: true })
// Les specs qu'un merge met sur `develop`, au format du faux
const summary = (first) => [
  ["resume-du-matin", "01", "mise-en-forme", "Mise en forme du résumé", first, true],
  ["resume-du-matin", "02", "envoi", "Envoi du résumé", "approved", true],
]
const alerts = ["alertes", "02", "envoi-des-alertes", "Envoi des alertes", "implemented", true]
const onDevelop = (...rows) => scriptFake({ specs: { [listed.repo]: rows } })

// Rechargée par son adresse, comme à la visite suivante
async function openProject(project) {
  await screens.openForm(`${LIST}/${project.id}`)
  await featuresCard().getByText("Collecte des sources").or(featuresCard().getByText(UNREADABLE)).first().waitFor()
}

async function openFeature(title) {
  await featuresCard().getByRole("row", { name: `Voir le détail : ${title}` }).click()
  await dialog().waitFor()
  await page.waitForTimeout(600)
  return flat(await dialog().innerText())
}

async function closeFeature() {
  await dialog().getByRole("button", { name: "Fermer" }).first().click()
  await page.locator('[role="dialog"][data-state="open"]').waitFor({ state: "hidden" })
}

// Les squelettes de la ligne restent jusqu'à la réponse du dépôt
async function listedCells(project) {
  await screens.openList(LIST)
  await screens.search(prefix)
  const row = screens.rows().and(page.locator(`[aria-label="Voir le détail : ${project.name}"]`))
  await row.locator('[data-slot="skeleton"]').first().waitFor({ state: "detached" })
  return row.evaluate((node) => {
    const [, , features, current, , , cards] = node.cells
    const rings = [...features.querySelectorAll('[role="img"][aria-label]')].map((ring) => ring.getAttribute("aria-label"))
    const text = (cell) => cell.innerText.replace(/\s+/g, " ").trim()
    return { features: rings.join(" | ") || text(features), current: text(current), cards: text(cards) }
  })
}

await play(
  "features-projet",
  [
    ["app contre le faux agent-os", () => requireFakeAgentOs(session.context)],
    ["page du projet", async (report) => {
      seedDevProject(listed)
      seedDevCard({ ...card, projectId: listed.id, priority: "HAUTE", status: "EN_COURS" })
      await openProject(listed)
      const [features, current, kanban] = await factTexts(page)
      report.check(
        features === "FeaturesMVP · 1 sur 2 livréesPost-MVP · 0 sur 1 livrée" &&
          current === "En coursAlertes1 sur 2 sub-projects livrés" &&
          kanban === "Kanban1 carte ouverte",
        "les faits comptent chaque phase seule, la feature en cours et les cartes ouvertes",
        `${features} ; ${current} ; ${kanban}`,
      )
      const rows = await featureRows()
      report.check(
        rowSays(rows, "Résumé du matin", "À cadrer") && rowSays(rows, "Collecte des sources", "Livrée") && rowSays(rows, "Alertes", "En cours", "Envoi des alertes"),
        "les features de la BRAINSTORM sont « À cadrer », « Livrée » et « En cours »",
        rows.join(" / "),
      )
      const apart = rows.findIndex((row) => row.includes("specs sans feature"))
      report.check(apart > 0 && rows.slice(apart + 1).some((row) => row.includes("correctifs")), "les specs d'aucune feature se rangent à part", rows.slice(apart).join(" / "))
    }],
    ["fiche d'une feature", async (report) => {
      const address = page.url()
      const text = await openFeature("Alertes")
      const number = one(`select number from dev_tracking."DevCard" where id = '${card.id}'`)
      report.check(
        text.includes("1 sur 2") && text.includes(`C-${number} · En cours`) && !text.includes("Relance des envois"),
        "deux sub-projects dont un livré et un « En cours » avec sa carte, la spec archivée absente",
        text,
      )
      const links = await dialog().locator("a").evaluateAll((all) => all.map((link) => link.getAttribute("href")))
      const root = `https://github.com/${listed.repo}/blob/develop/docs/superpowers`
      report.check(
        links.includes(`${root}/specs/alertes/02-envoi-des-alertes-design.md`) && links.includes(`${root}/plans/alertes/02-envoi-des-alertes.md`) && page.url() === address,
        "chaque ligne ouvre sa spec et son plan sur GitHub, la fiche hors de l'adresse",
        links.join(" | "),
      )
      await closeFeature()
    }],
    ["découper depuis la fiche", async (report) => {
      const text = await openFeature("Résumé du matin")
      report.check(text.includes("Pas encore découpée : aucune spec dans le dépôt."), "la feature « À cadrer » le dit", text)
      await dialog().getByRole("button", { name: "Découper", exact: true }).click()
      const form = newSession()
      await form.waitFor()
      await form.getByRole("combobox", { name: "Feature", exact: true }).getByText("Résumé du matin").waitFor()
      const field = async (name) => flat(await form.getByRole("combobox", { name, exact: true }).innerText())
      const preset = [await field("Session"), await field("Projet"), await field("Feature")]
      report.check(
        preset[0] === "Découper une feature" && preset[1].includes(listed.name) && preset[2] === "Résumé du matin",
        "« Découper » ouvre le formulaire, type, projet et feature remplis",
        preset.join(" ; "),
      )
      await form.getByRole("button", { name: "Lancer la session" }).click()
      await screens.toasts().filter({ hasText: "Session lancée" }).first().waitFor()
      await page.waitForURL((url) => url.pathname.startsWith(`${SPECS}/`))
      const titled = await shown(main().getByRole("heading", { name: "Résumé du matin" }))
      report.check(
        titled && page.url() === `${BASE}${SPECS}/${splitSession("id")}`,
        "après le lancement, la page de la session s'ouvre",
        page.url().replace(BASE, ""),
      )
    }],
    ["découpage en attente de merge", async (report) => {
      const spec = (...parts) => producedSpec("resume-du-matin", ...parts)
      await moveRun(splitSession(`"runId"`), "done", {
        pr_url: `https://github.com/${listed.repo}/pull/57`,
        produced_specs: [spec("01", "mise-en-forme", "Mise en forme du résumé"), spec("02", "envoi", "Envoi du résumé", ["01"])],
      })
      await openProject(listed)
      const text = await openFeature("Résumé du matin")
      const offered = await dialog().getByRole("button", { name: "Découper", exact: true }).count()
      report.check(
        text.includes("Découpage en attente de merge.") && offered === 0,
        "la pull request ouverte, la fiche l'attend et ne propose plus « Découper »",
        text,
      )
      await closeFeature()
    }],
    ["merge du découpage", async (report) => {
      await onDevelop(...summary("approved"))
      const status = await merged("docs/specs-resume-du-matin", 57)
      await openProject(listed)
      const rows = await featureRows()
      report.check(
        status === 204 && rowSays(rows, "Résumé du matin", "Cadrée", "Mise en forme du résumé"),
        "au merge, la feature est « Cadrée » dès l'affichage suivant",
        `${status} ; ${rows.join(" / ")}`,
      )
      report.check(
        cardRows() === `EN_COURS ${card.subproject} | PRET resume-du-matin/01-mise-en-forme | PRET resume-du-matin/02-envoi`,
        "ses deux cartes sont « Prêt »",
        cardRows(),
      )
    }],
    ["merge qui livre un sub-project", async (report) => {
      await openProject(listed)
      await onDevelop(...summary("approved"), alerts)
      // L'ouverture d'une pull request fait relire les pages admin : la lecture du dépôt, elle, reste gardée
      const opened = await sendPullRequestEvent({ repo: listed.repo, branch: "feat/alertes", number: 58 })
      await openProject(listed)
      const before = (await factTexts(page))[0]
      report.check(
        before.endsWith("Post-MVP · 0 sur 1 livrée"),
        "le dépôt a changé, sa lecture reste gardée malgré les pages relues",
        before,
      )
      const status = await merged("feat/alertes", 58)
      await openProject(listed)
      const after = (await factTexts(page))[0]
      report.check(
        opened === 204 && status === 204 && after === "FeaturesMVP · 1 sur 2 livréesPost-MVP · 1 sur 1 livrée",
        "au merge, le compteur de la phase avance",
        `${before} puis ${after}`,
      )
      const rows = await featureRows()
      const text = await openFeature("Alertes")
      report.check(
        rowSays(rows, "Alertes", "Livrée") && text.includes("2 sur 2") && cardRows().startsWith(`FAIT ${card.subproject}`),
        "le sub-project est « Livré », la feature « Livrée » et sa carte « Fait »",
        `${text} ; ${cardRows()}`,
      )
      await closeFeature()
    }],
    ["merge sans carte en cours", async (report) => {
      await onDevelop(...summary("implemented"), alerts)
      // Aucune carte ne prend cette pull request : seul l'oubli de sa lecture fait relire le dépôt
      const status = await merged("feat/resume-du-matin", 59)
      await openProject(listed)
      const rows = await featureRows()
      report.check(
        status === 204 && rowSays(rows, "Résumé du matin", "En cours", "02 · Envoi du résumé"),
        "le merge d'une pull request qu'aucune carte ne porte fait avancer la feature",
        `${status} ; ${rows.join(" / ")}`,
      )
    }],
    ["liste des projets", async (report) => {
      const cells = await listedCells(listed)
      report.check(
        cells.features === "MVP : 1 sur 2 livrées | Post-MVP : 1 sur 1 livrée" &&
          cells.current === "Résumé du matin 1 sur 2 sub-projects livrés" &&
          cells.cards === "2",
        "la ligne du projet montre la même avancée : deux anneaux, la feature en cours et ses cartes ouvertes",
        JSON.stringify(cells),
      )
    }],
    ["agent-os injoignable", async (report) => {
      seedDevProject(mute)
      const down = { status: 503 }
      await scriptFake({
        "GET /repos": down,
        [`GET /repos/${mute.repo}/features`]: down,
        [`GET /repos/${mute.repo}/specs`]: down,
      })
      await openProject(mute)
      const [features, current] = await factTexts(page)
      const said = await shown(featuresCard().getByText(UNREADABLE))
      const kept = [
        await shown(main().getByText("Les cartes de ce projet.")),
        await shown(main().getByText("Raccourcis")),
        await shown(main().getByRole("link", { name: /Specs & docs/ })),
      ]
      report.check(
        said && features === "Features—" && current === "En cours—" && kept.every(Boolean),
        "la page dit les features indisponibles, Kanban, journal et liens affichés",
        `${features} ; ${current} ; ${kept}`,
      )
      const repo = main().getByRole("textbox", { name: "Dépôt", exact: true })
      const locked = (await repo.count()) === 1 && !(await repo.isEditable()) && (await repo.inputValue()) === mute.repo
      const warned = await main().getByText("Liste des dépôts indisponible pour le moment.").isVisible()
      report.check(locked && warned, "le dépôt se lit sans se changer, la raison dessous", `champ figé : ${locked}, raison : ${warned}`)
      const cells = await listedCells(mute)
      report.check(cells.features === "Indisponible", "la liste le dit sur sa ligne", JSON.stringify(cells))
    }],
    ["agent-os rétabli", async (report) => {
      await scriptFake({})
      await openProject(mute)
      const back = await featuresCard().getByText("Collecte des sources").isVisible()
      report.check(back, "les features reviennent dès l'affichage suivant, l'échec n'étant pas gardé")
    }],
    consoleStep(errors),
  ],
  async (report) => {
    const stage = cleanupStage(report)
    await stage("faux agent-os", () => scriptFake({}))
    // Plus aucune lecture des runs pendant que les données partent
    await stage("page", () => page.goto(`${BASE}/api/health`))
    await stage("runs du faux agent-os", async () => interruptRuns((await runsOf(listed.repo)).map(({ id }) => id)))
    await stage("données", () => {
      const left = [listed, mute].map(({ id }) => purgeDevProject(id))
      report.check(left.every((counts) => counts === "0 0"), "nettoyage : ni carte ni projet restant", left.join(" | "))
    })
    await stage("déconnexion", () => checkedSignOut(report, session))
  },
)
