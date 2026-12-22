// Parcours du journal privé des expériences : l'Historique liste les opportunités acceptées (ordre, « via », journal « — » tant
// qu'il est à écrire), la fiche d'une expérience s'écrit par son formulaire (gabarit prérempli, rôle de sortie, bilan), reçoit
// des notes ajoutées, modifiées et supprimées par leur ligne, la suppression de l'opportunité est refusée tant qu'un journal
// existe, puis le journal part avec ses notes. Un agent écrit un journal par le serveur MCP du CRM (section du bilan, note) :
// un journal rempli lui est refusé à la suppression, un journal vide non. Tout porte le préfixe du passage.

import {
  apiKeyScreens, callTool, cleanupStage, closeAdmin, connectMcp, deleteArgs, flat, one, openAdmin, play, purgeCrmLeftovers, refusalDetail, refusalOf,
  runPrefix, sampleErrors, sql, BASE,
} from "./_common.mjs"

const prefix = runPrefix()
const names = {
  key: `${prefix} journal`,
  acme: `${prefix} Acme`,
  globex: `${prefix} Globex`,
  initech: `${prefix} Initech`,
  umbrella: `${prefix} Umbrella`,
  cdi: `${prefix} CDI`,
  alternance: `${prefix} alternance`,
  stage: `${prefix} stage`,
  refused: `${prefix} refusée`,
  exitRole: "Lead developer",
  bilan: "Équipe de cinq personnes, ambiance saine.",
  noteFirst: `${prefix} premier retour de l'équipe`,
  noteEdited: `${prefix} retour de l'équipe, repris`,
  noteSecond: `${prefix} second retour`,
  section: "Un bon souvenir de la direction technique.",
  agentNote: `${prefix} note de l'agent`,
}
// Ids lisibles sous le préfixe : la fiche d'une expérience se retrouve par l'id de son opportunité
const ids = {
  acme: `${prefix}-acme`,
  globex: `${prefix}-globex`,
  initech: `${prefix}-initech`,
  umbrella: `${prefix}-umbrella`,
  cdi: `${prefix}-cdi`,
  alternance: `${prefix}-alternance`,
  stage: `${prefix}-stage`,
  refused: `${prefix}-refusee`,
}
const DENIED = "Supprimez d'abord le journal de cette expérience."

const session = await openAdmin({ timeout: 60_000 })
const { page, errors, screens } = session
const { createKey, deleteKey } = apiKeyScreens(page)
const state = { key: "", client: null, noteId: "" }

const call = (name, args) => callTool(state.client, name, args)
const journalRow = (opportunityId) => sql(`select coalesce("exitRole", '') || '|' || coalesce(details, '') from freelance."EngagementJournal" where "opportunityId" = '${opportunityId}'`)
const journalCount = (opportunityId) => Number(one(`select count(*) from freelance."EngagementJournal" where "opportunityId" = '${opportunityId}'`))
const noteCount = (opportunityId) => Number(one(`select count(*) from freelance."EngagementNote" where "opportunityId" = '${opportunityId}'`))
const historyRow = (name) => screens.rows().filter({ hasText: name })
// Apostrophes doublées pour un littéral SQL
const lit = (text) => text.replaceAll("'", "''")

async function openHistory() {
  await screens.openList("/admin/historique")
  await screens.search(prefix)
}

const openPage = (opportunityId) => screens.openForm(`/admin/historique/${opportunityId}`)

const confirmDelete = () => page.getByRole("alertdialog").getByRole("button", { name: "Supprimer", exact: true }).click()

async function addNote(text) {
  // Les toasts empilés couvrent le « + », et le pointeur posé dessus les retient
  await page.mouse.move(0, 0)
  await screens.toasts().first().waitFor({ state: "detached" })
  await page.getByRole("textbox", { name: "Nouvelle note", exact: true }).fill(text)
  await page.getByRole("button", { name: "Ajouter la note", exact: true }).click()
  await screens.toasts().filter({ hasText: "Note ajoutée" }).first().waitFor()
  await page.locator("li").filter({ hasText: text }).waitFor()
}

// Retire par SQL ce que le passage a laissé : journaux avec leurs notes, puis le CRM sous le préfixe
function purge(report) {
  sql(`
    DELETE FROM freelance."EngagementNote" WHERE "opportunityId" LIKE '${prefix}-%';
    DELETE FROM freelance."EngagementJournal" WHERE "opportunityId" LIKE '${prefix}-%';
    DELETE FROM auth.apikey WHERE name LIKE '${prefix} %';
  `)
  const purged = purgeCrmLeftovers(prefix)
  const keys = one(`select count(*) from auth.apikey where name like '${prefix} %'`)
  report.check(purged.left === 0 && keys === "0", "aucune ligne du passage ne reste en base", `${purged.removed} retirée(s) en fin de passage, ${keys} clé(s)`)
}

await play(
  "historique-experiences",
  [
    ["préparation", async (report) => {
      sql(`
        INSERT INTO freelance."Company" (id, slug, name, types, sectors, "updatedAt")
          VALUES ('${ids.acme}', '${prefix}-acme', '${names.acme}', '{CLIENT_FINAL}', '{}', now()),
                 ('${ids.globex}', '${prefix}-globex', '${names.globex}', '{ESN_RECRUTEMENT}', '{}', now()),
                 ('${ids.initech}', '${prefix}-initech', '${names.initech}', '{CLIENT_FINAL}', '{}', now()),
                 ('${ids.umbrella}', '${prefix}-umbrella', '${names.umbrella}', '{CLIENT_FINAL}', '{}', now());
        INSERT INTO freelance."Opportunity" (id, title, status, contract, "startMonth", "clientId", "intermediaryId", "updatedAt")
          VALUES ('${ids.cdi}', '${names.cdi}', 'ACCEPTEE', 'CDI', '2022-04-01', '${ids.acme}', '${ids.globex}', now()),
                 ('${ids.alternance}', '${names.alternance}', 'ACCEPTEE', 'ALTERNANCE', '2020-10-01', '${ids.initech}', null, now()),
                 ('${ids.stage}', '${names.stage}', 'ACCEPTEE', 'STAGE', '2019-06-01', '${ids.umbrella}', null, now()),
                 ('${ids.refused}', '${names.refused}', 'REFUSEE', 'CDI', '2023-01-01', '${ids.umbrella}', null, now());
      `)
      const seeded = one(`select count(*) from freelance."Opportunity" where id like '${prefix}-%'`)
      report.check(seeded === "4", "trois opportunités acceptées (CDI via une ESN, alternance, stage) et une refusée semées", names.cdi)
    }],
    ["Historique", async (report) => {
      await openHistory()
      const texts = (await screens.rows().allInnerTexts()).map(flat).filter((text) => text.includes(prefix))
      const order = [names.acme, names.initech, names.umbrella].map((name) => texts.findIndex((text) => text.includes(name)))
      report.check(
        texts.length === 3 && order.every((index, rank) => index === rank) && !texts.some((text) => text.includes(names.refused)),
        "trois expériences de la plus récente à la plus ancienne, l'opportunité refusée n'y figure pas",
        texts.map((text) => text.slice(0, 60)).join(" / "),
      )
      const acme = texts[0] ?? ""
      report.check(
        acme.includes(`via ${names.globex}`) && /CDI/i.test(acme) && acme.includes("avr. 2022"),
        "la ligne du CDI montre « via » l'ESN, le contrat et sa période",
        acme.slice(0, 160),
      )
      const journalCell = flat(await historyRow(names.acme).locator("td").nth(4).innerText())
      report.check(journalCell === "—" && !/Rempli|À écrire/.test(acme), "un journal à écrire se rend par « — », sans badge « À écrire »", journalCell)
      const trash = await historyRow(names.acme).getByRole("button", { name: `Supprimer le journal de ${names.acme}` }).isDisabled()
      report.check(trash, "la corbeille du journal est désactivée tant que le journal n'existe pas")
    }],
    ["fiche d'une expérience", async (report) => {
      await historyRow(names.acme).locator("td").first().click()
      await page.waitForURL(`${BASE}/admin/historique/${ids.cdi}`)
      const title = flat(await page.locator("main h1:visible").first().innerText())
      const main = flat(await page.locator("main").innerText())
      report.check(title === names.acme && main.includes(`via ${names.globex}`), "le clic d'une ligne ouvre la page de la fiche : h1 au nom de l'entreprise, badge « via »", title)
      report.check(main.includes("Aucun bilan pour l'instant."), "sans bilan, la carte Journal montre « Aucun bilan pour l'instant. »")
      report.check(!/Phases|Chantiers/.test(main), "une expérience sans suivi de mission ne montre ni phases ni chantiers")
      const disabled = await page.getByRole("button", { name: "Supprimer le journal", exact: true }).isDisabled()
      report.check(disabled, "le bouton « Supprimer le journal » est désactivé")
    }],
    ["écrire le journal", async (report) => {
      await openPage(ids.cdi)
      await page.getByRole("link", { name: "Modifier", exact: true }).click()
      await page.waitForURL(`${BASE}/admin/historique/${ids.cdi}/modifier`)
      await page.getByRole("heading", { level: 1, name: `Journal de ${names.acme}` }).waitFor()
      const form = page.locator("main form").filter({ visible: true })
      await form.locator(".ProseMirror").waitFor()
      // Hydratation avant la première saisie
      await page.waitForTimeout(1500)
      const prefilled = flat(await form.innerText())
      report.check(
        prefilled.includes("Rôle et équipe") && prefilled.includes("Pitch"),
        "le journal s'édite en page, au nom de l'expérience et au gabarit du bilan",
      )
      report.check(await form.getByRole("textbox", { name: "Mois de fin" }).count() + (await form.getByText("Mois de fin").count()) > 0, "un CDI propose le mois de fin")
      await form.getByRole("textbox", { name: "Rôle de sortie", exact: true }).fill(names.exitRole)
      // Le dernier bloc du gabarit est un titre : Entrée ouvre un paragraphe dessous, le texte entre dans « Pitch »
      const editor = form.locator(".ProseMirror")
      await editor.click()
      await page.keyboard.press("Control+End")
      await page.keyboard.press("Enter")
      await page.keyboard.type(names.bilan)
      await page.waitForTimeout(500)
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Journal mis à jour" }).first().waitFor()
      await page.waitForURL(`${BASE}/admin/historique/${ids.cdi}`)
      const saved = journalRow(ids.cdi)
      report.check(saved.startsWith(`${names.exitRole}|`) && saved.includes(names.bilan), "l'enregistrement écrit le rôle de sortie et le bilan en base", saved.slice(0, 80))
      await openPage(ids.cdi)
      const main = flat(await page.locator("main").innerText())
      report.check(main.includes(names.bilan) && !main.includes("Aucun bilan pour l'instant."), "la carte Journal montre le bilan écrit")
    }],
    ["Historique après écriture", async (report) => {
      await openHistory()
      const row = flat(await historyRow(names.acme).innerText())
      report.check(row.includes("Rempli") && row.includes(`→ ${names.exitRole}`), "la ligne montre le badge « Rempli » et le rôle de sortie", row.slice(0, 160))
    }],
    ["notes", async (report) => {
      await openPage(ids.cdi)
      await addNote(names.noteFirst)
      state.noteId = one(`select id from freelance."EngagementNote" where text = '${lit(names.noteFirst)}'`)
      report.check(noteCount(ids.cdi) === 1, "une note ajoutée est en base", state.noteId)
      const row = () => page.locator("li").filter({ hasText: names.noteFirst })
      await row().hover()
      await row().getByRole("button", { name: /^Modifier la note/ }).click()
      const field = page.getByRole("textbox", { name: "Note", exact: true })
      await field.fill(names.noteEdited)
      await page.getByRole("button", { name: "Enregistrer", exact: true }).click()
      await screens.toasts().filter({ hasText: "Note mise à jour" }).first().waitFor()
      const text = one(`select text from freelance."EngagementNote" where id = '${state.noteId}'`)
      report.check(text === names.noteEdited, "la note modifiée par sa ligne est enregistrée", text)
      const edited = page.locator("li").filter({ hasText: names.noteEdited })
      await edited.waitFor()
      await edited.hover()
      await edited.getByRole("button", { name: /^Supprimer la note/ }).click()
      await page.getByRole("button", { name: "Supprimer", exact: true }).click()
      await screens.toasts().filter({ hasText: "Note supprimée" }).first().waitFor()
      report.check(noteCount(ids.cdi) === 0, "la note supprimée par sa ligne est retirée de la base")
      await addNote(names.noteSecond)
      report.check(noteCount(ids.cdi) === 1, "une seconde note reste, pour la suppression du journal")
    }],
    ["lien d'une note", async (report) => {
      const noteId = one(`select id from freelance."EngagementNote" where text = '${lit(names.noteSecond)}'`)
      await screens.goto(`/admin/historique/note/${noteId}`)
      await page.waitForURL(`${BASE}/admin/historique/${ids.cdi}`)
      report.check(true, "le lien d'une note mène à la fiche de son expérience", `/admin/historique/${ids.cdi}`)
      await screens.goto("/admin/historique/note/00000000-0000-7000-8000-000000000000")
      await page.waitForTimeout(1000)
      const body = flat(await page.locator("body").innerText())
      report.check(/could not be found|introuvable|404/i.test(body), "une note inconnue rend une page introuvable", body.slice(0, 100))
    }],
    ["ligne Journal de l'opportunité", async (report) => {
      const detail = await screens.detailText(`/admin/opportunites?detail=${ids.cdi}`)
      const link = screens.dialog().locator(`a[href="/admin/historique/${ids.cdi}"]`)
      report.check(detail.includes("Journal") && (await link.count()) === 1, "la vue détail de l'opportunité acceptée porte la ligne « Journal » vers la fiche", `${await link.count()} lien(s)`)
    }],
    ["suppression de l'opportunité refusée", async (report) => {
      await screens.openList("/admin/opportunites")
      await screens.search(names.cdi)
      await screens.rows().filter({ hasText: names.cdi }).getByRole("button", { name: /^Supprimer/ }).click()
      await confirmDelete()
      await page.getByText(DENIED).first().waitFor()
      const stillThere = one(`select count(*) from freelance."Opportunity" where id = '${ids.cdi}'`)
      report.check(stillThere === "1" && journalCount(ids.cdi) === 1, `la suppression est refusée (« ${DENIED} ») et rien n'est écrit`)
    }],
    ["suppression du journal", async (report) => {
      await openPage(ids.cdi)
      await page.getByRole("button", { name: "Supprimer le journal", exact: true }).click()
      const dialog = page.getByRole("alertdialog")
      await dialog.waitFor()
      const text = flat(await dialog.innerText())
      report.check(text.includes("Le bilan et les notes sont supprimés. L'opportunité reste au CRM."), "la confirmation dit que le bilan et les notes partent, l'opportunité reste")
      await confirmDelete()
      await screens.toasts().filter({ hasText: "Journal supprimé" }).first().waitFor()
      report.check(journalCount(ids.cdi) === 0 && noteCount(ids.cdi) === 0, "le journal est supprimé avec ses notes", `${journalCount(ids.cdi)} journal, ${noteCount(ids.cdi)} note(s)`)
      await openPage(ids.cdi)
      const main = flat(await page.locator("main").innerText())
      report.check(main.includes("Aucun bilan pour l'instant."), "la fiche revient à « Aucun bilan pour l'instant. »")
      await openHistory()
      const journalCell = flat(await historyRow(names.acme).locator("td").nth(4).innerText())
      report.check(journalCell === "—", "la cellule Journal de l'Historique revient à « — »", journalCell)
    }],
    ["agent : client MCP", async (report) => {
      state.key = await createKey(names.key)
      state.client = await connectMcp("crm", state.key)
      const { tools } = await state.client.listTools()
      const entities = tools.find((tool) => tool.name === "crm_create")?.inputSchema?.properties?.entity?.enum ?? []
      report.check(entities.includes("engagement-journal") && entities.includes("engagement-note"), "crm_create propose les entités engagement-journal et engagement-note")
    }],
    ["agent : journal et note", async (report) => {
      const created = await call("crm_create", { entity: "engagement-journal", data: { opportunityId: ids.alternance } })
      const fetched = await call("crm_fetch", { entity: "engagement-journal", id: ids.alternance })
      report.check(created.id === ids.alternance && fetched.state === "to_write", "crm_create ouvre le journal de l'alternance au gabarit, état à écrire", fetched.state)
      await call("crm_update", {
        entity: "engagement-journal",
        id: ids.alternance,
        detailsSection: { heading: "Ressenti", content: names.section },
      })
      const written = await call("crm_fetch", { entity: "engagement-journal", id: ids.alternance })
      report.check(written.state === "written" && written.details.includes(names.section), "crm_update avec detailsSection remplit la section Ressenti, état rempli", written.state)
      const note = await call("crm_create", { entity: "engagement-note", data: { opportunityId: ids.alternance, text: names.agentNote } })
      const listed = await call("crm_query", { entity: "engagement-note", filters: { opportunityId: ids.alternance } })
      report.check(noteCount(ids.alternance) === 1 && JSON.stringify(listed).includes(names.agentNote), "crm_create d'une note l'écrit, crm_query la liste", note.id)
    }],
    ["agent : suppression d'un journal", async (report) => {
      const refusal = await refusalOf(call("crm_delete", deleteArgs("engagement-journal", ids.alternance, names.alternance)))
      report.check(
        refusal !== null && refusal.includes("holds content") && journalCount(ids.alternance) === 1,
        "crm_delete d'un journal rempli est refusé, le journal reste",
        refusalDetail(refusal, 120),
      )
      await call("crm_create", { entity: "engagement-journal", data: { opportunityId: ids.stage } })
      const deleted = await call("crm_delete", deleteArgs("engagement-journal", ids.stage, names.stage))
      report.check(journalCount(ids.stage) === 0 && one(`select count(*) from freelance."Opportunity" where id = '${ids.stage}'`) === "1", "crm_delete d'un journal vide le supprime, l'opportunité reste", JSON.stringify(deleted).slice(0, 80))
    }],
    ["console", async (report) => {
      // Les logos des vraies entreprises de la base de dev répondent 404 quand le bucket R2 de dev est désynchronisé : sans rapport
      const own = errors.filter((error) => !error.includes("/admin/api/assets/"))
      report.check(own.length === 0, "aucune erreur de console émise par l'app", sampleErrors(own))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    if (state.key) await stage("suppression de la clé", () => deleteKey(names.key))
    // Le SQL passe avant la déconnexion : un serveur tombé pendant le passage ne doit rien laisser dans la base réelle
    await stage("nettoyage", async () => purge(report))
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
