// Parcours des chantiers d'un client actif : création, glisser de Backlog à En cours, puis dans le détail tâches, livrable
// (dépôt d'un zip et d'un faux .docx refusés, d'un vrai .docx accepté) et point ouvert résolu. La suppression du chantier
// emporte son livrable et son objet du bucket R2 de dev. Tout porte le préfixe du passage.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { crc32 } from "node:zlib"

import {
  BASE, dayFromNow, isoDay, one, play, runPrefix, sql, purgeCrmLeftovers, openAdmin, closeAdmin, sampleErrors,
} from "./_common.mjs"

const prefix = runPrefix()
const names = {
  client: `Acme ${prefix}`,
  esn: `Globex ${prefix}`,
  opportunity: `${prefix} mission`,
  seedPhase: `${prefix} BDC T1`,
  workstream: `${prefix} Refonte du moteur de recherche`,
  taskA: "Brancher la file d'événements",
  taskB: "Mesurer la charge",
  deliverable: "Rapport de charge",
  openPoint: "Accès à l'environnement de préproduction",
  resolution: "Accès ouvert par l'équipe infra de Globex",
  pptx: `${prefix}-rapport.pptx`,
  zip: `${prefix}-archive.zip`,
  docx: `${prefix}-note.docx`,
  fakeDocx: `${prefix}-faux.docx`,
}
// Ids lisibles sous le préfixe : le client se retrouve par son id dans l'adresse de sa page
const ids = { client: `${prefix}-acme`, esn: `${prefix}-globex`, opportunity: `${prefix}-mission` }

// Un fichier Office doit être un ZIP dont [Content_Types].xml déclare la partie principale de son format : la route prouve les octets, pas le nom.
const OFFICE = "application/vnd.openxmlformats-officedocument"

function zipStored(entries) {
  const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b }
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, content] of entries) {
    const data = Buffer.from(content)
    const nameBytes = Buffer.from(name)
    const shared = [u16(20), u16(0), u16(0), u16(0), u16(0), u32(crc32(data)), u32(data.length), u32(data.length), u16(nameBytes.length), u16(0)]
    const local = Buffer.concat([u32(0x04034b50), ...shared, nameBytes, data])
    centrals.push(Buffer.concat([u32(0x02014b50), u16(20), ...shared, u16(0), u16(0), u16(0), u32(0), u32(offset), nameBytes]))
    locals.push(local)
    offset += local.length
  }
  const directory = Buffer.concat(centrals)
  const end = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(directory.length), u32(offset), u16(0)])
  return Buffer.concat([...locals, directory, end])
}

const ooxml = (part, type) =>
  zipStored([
    ["[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/${part}" ContentType="${OFFICE}.${type}.main+xml"/></Types>`],
    [part, "<root/>"],
  ])

const files = mkdtempSync(join(tmpdir(), "portfolio-verify-"))
const pptxPath = join(files, names.pptx)
const zipPath = join(files, names.zip)
writeFileSync(pptxPath, ooxml("ppt/presentation.xml", "presentationml.presentation"))
const docxPath = join(files, names.docx)
const fakeDocxPath = join(files, names.fakeDocx)
writeFileSync(docxPath, ooxml("word/document.xml", "wordprocessingml.document"))
writeFileSync(fakeDocxPath, "simple texte renommé en docx")
writeFileSync(zipPath, Buffer.from("PK\x03\x04 archive fictive\n", "latin1"))

const session = await openAdmin({ timeout: 60_000 })
const { page, context, errors, screens } = session
const state = { id: "", fileHref: "" }

const workstreamRow = () => screens.rows().filter({ hasText: names.workstream })
// La modale du détail : la saisie d'un popover ou le formulaire ne portent pas le titre du chantier
const detail = () => page.locator('[role="dialog"][data-state="open"]').filter({ hasText: names.workstream }).first()
const deliverableRow = () => detail().locator("li").filter({ hasText: names.deliverable })
const workstreamCount = () => Number(one(`select count(*) from freelance."Workstream" where title = '${names.workstream}'`))
const deliverableCount = () => Number(one(`select count(*) from freelance."WorkstreamDeliverable" where "workstreamId" = '${state.id}'`))
const rowText = async () => ((await workstreamRow().textContent()) ?? "").replace(/\s+/g, " ")

async function openMission(query = "") {
  await screens.goto(`/admin/missions/${ids.client}${query}`)
  // Le détail ouvert par `?detail=` rend la page `aria-hidden` : son titre n'est plus trouvable par rôle
  await (query.includes("detail=")
    ? detail().waitFor()
    : page.getByRole("heading", { level: 1, name: names.client }).waitFor())
  // Hydratation avant le premier clic
  await page.waitForTimeout(1500)
}

const openDetail = () => openMission(`?detail=${state.id}`)

const showBoard = () => page.getByRole("tab", { name: "Board" }).click()

async function addItem(label, text) {
  const field = detail().getByRole("textbox", { name: label, exact: true })
  await field.fill(text)
  // Deux Entrée de suite : la seconde, pendant l'envoi, ne crée pas de doublon
  await field.press("Enter")
  await field.press("Enter")
}

async function confirmDelete() {
  await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer", exact: true }).click()
}

async function deleteWorkstream() {
  await workstreamRow().getByRole("button", { name: `Supprimer ${names.workstream}` }).click()
  await confirmDelete()
  await screens.toasts().filter({ hasText: "Chantier supprimé" }).first().waitFor()
}

// Le fichier se choisit au bout du champ d'emplacement et ne part qu'à l'enregistrement
async function dropFile(path, { group } = {}) {
  await deliverableRow().hover()
  await deliverableRow().getByRole("button", { name: `Modifier ${names.deliverable}` }).click()
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    detail().getByRole("button", { name: "Choisir un fichier" }).click(),
  ])
  await chooser.setFiles(path)
  if (group) await detail().locator("li form").getByRole("textbox", { name: "Groupe" }).fill(group)
  await detail().getByRole("button", { name: "Enregistrer", exact: true }).click()
}

// Un dépôt refusé laisse la ligne en modification
const cancelEdit = () => detail().getByRole("button", { name: "Annuler", exact: true }).click()

await play(
  "chantiers-mission",
  [
    ["préparation", async (report) => {
      const today = isoDay(dayFromNow(0))
      sql(`
        insert into freelance."Company" (id, slug, name, types, sectors, "updatedAt")
          values ('${ids.client}', '${prefix}-acme', '${names.client}', '{CLIENT_FINAL}', '{}', now()),
                 ('${ids.esn}', '${prefix}-globex', '${names.esn}', '{ESN_RECRUTEMENT}', '{}', now());
        insert into freelance."Opportunity" (id, title, status, contract, "clientId", "intermediaryId", "updatedAt")
          values ('${ids.opportunity}', '${names.opportunity}', 'ACCEPTEE', 'FREELANCE', '${ids.client}', '${ids.esn}', now());
        insert into freelance."MissionPhase" (id, label, "startDate", "endDate", "dailyRate", "soldDays", "opportunityId", "contractorId", "updatedAt")
          values ('${prefix}-phase', '${names.seedPhase}', '${isoDay(dayFromNow(-10))}', '${isoDay(dayFromNow(20))}', 600, 40,
                  '${ids.opportunity}', '${ids.esn}', now());
      `)
      const seeded = one(`select count(*) from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}'`)
      report.check(seeded === "1", "client, ESN, opportunité acceptée et phase du jour semés", `${names.client} via ${names.esn}, ${today}`)
    }],
    ["création", async (report) => {
      await openMission()
      await page.getByRole("button", { name: "Nouveau chantier" }).click()
      // Par son titre : `dialog()` vise la dernière couche ouverte, la liste du combobox « Type » prendrait sa place
      const form = page.locator('[role="dialog"][data-state="open"]').filter({ has: page.getByRole("heading", { name: "Nouveau chantier" }) })
      await form.getByRole("textbox", { name: "Titre", exact: true }).fill(names.workstream)
      await screens.choose(form, "Priorité", "Haute")
      await form.getByRole("combobox", { name: "Type", exact: true }).click()
      await page.getByRole("option", { name: "Architecture" }).click()
      await page.getByRole("option", { name: "Développement" }).click()
      // Un clic sur le titre referme la liste sans fermer la modale, ce que ferait Échap
      await form.getByRole("heading").first().click()
      await form.getByRole("spinbutton", { name: "Estimation (j)", exact: true }).fill("8")
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Chantier créé" }).first().waitFor()
      await form.waitFor({ state: "hidden" })
      await workstreamRow().waitFor()
      state.id = one(`select id from freelance."Workstream" where title = '${names.workstream}'`)
      const saved = one(
        `select status || '|' || priority || '|' || "estimatedDays" || '|' || array_to_string(array(select t from unnest(types) t order by t), ',')
           from freelance."Workstream" where id = '${state.id}'`,
      )
      report.check(
        saved === "BACKLOG|HAUTE|8|ARCHITECTURE,DEVELOPPEMENT",
        "le chantier est créé en Backlog, priorité Haute, types Architecture et Développement, estimation 8",
        saved,
      )
      const row = await rowText()
      // Sans tâche, la colonne Tâches ne montre aucun anneau.
      const rings = await workstreamRow().getByRole("img", { name: /^Tâches/ }).count()
      report.check(/Backlog/.test(row) && rings === 0, "la table le montre en Backlog, sans anneau de tâches", `${row.slice(0, 120)} · ${rings} anneau(x)`)
      await openDetail()
      const template = (await detail().getByRole("heading", { name: /Contexte/ }).count()) + (await detail().getByRole("heading", { name: /Ressources/ }).count())
      report.check(template === 2, "son détail montre les titres du gabarit : Contexte et Ressources", `${template} titre(s) sur 2`)
    }],
    ["board", async (report) => {
      await openMission()
      await showBoard()
      await screens.dragCard(names.workstream, "EN_COURS")
      await screens.toasts().filter({ hasText: "Chantier déplacé" }).first().waitFor()
      const saved = await screens.eventually(() => one(`select status from freelance."Workstream" where id = '${state.id}'`) === "EN_COURS")
      report.check(saved, "glissé de Backlog à En cours : toast « Chantier déplacé », statut enregistré", one(`select status from freelance."Workstream" where id = '${state.id}'`))
      await openMission()
      await showBoard()
      await screens.column("EN_COURS").getByText(names.workstream).waitFor()
      const inBacklog = await screens.column("BACKLOG").getByText(names.workstream).count()
      report.check(inBacklog === 0, "après rechargement, la carte reste dans la colonne En cours", `${inBacklog} carte(s) en Backlog`)
    }],
    ["tâches", async (report) => {
      await openDetail()
      await addItem("Nouvelle tâche", names.taskA)
      await detail().getByRole("checkbox", { name: names.taskA }).waitFor()
      await addItem("Nouvelle tâche", names.taskB)
      await detail().getByRole("checkbox", { name: names.taskB }).waitFor()
      await detail().getByRole("checkbox", { name: names.taskA }).check()
      const saved = await screens.eventually(() => one(`select count(*) from freelance."WorkstreamTask" where "workstreamId" = '${state.id}' and "doneOn" is not null`) === "1")
      const tasks = one(`select count(*) from freelance."WorkstreamTask" where "workstreamId" = '${state.id}'`)
      report.check(tasks === "2", "une double Entrée n'ajoute qu'une tâche", `${tasks} tâche(s) pour deux ajouts`)
      const decoration = await detail().locator("label", { hasText: names.taskA }).evaluate((label) => getComputedStyle(label).textDecorationLine)
      report.check(saved && decoration.includes("line-through"), "deux tâches ajoutées, la première cochée : libellé barré, fait enregistré", decoration)
      const counter = detail().getByText(/1 sur 2/).first()
      await counter.waitFor()
      const counterText = ((await counter.textContent()) ?? "").replace(/\s+/g, " ").trim()
      report.check(/\b1 sur 2\b/.test(counterText), "le compteur de la section Tâches dit « 1 sur 2 »", counterText)
      await openMission()
      const ring = workstreamRow().getByRole("img", { name: "Tâches : 1 sur 2" })
      report.check((await ring.count()) === 1, "l'anneau de la colonne Tâches porte « Tâches : 1 sur 2 »", await workstreamRow().getByRole("img").evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label")).join(", ")))
    }],
    ["livrable", async (report) => {
      await openDetail()
      await addItem("Nouveau livrable", names.deliverable)
      await deliverableRow().waitFor()
      await deliverableRow().getByRole("button", { name: /^Passer à/ }).click()
      const advanced = await screens.eventually(() => one(`select status from freelance."WorkstreamDeliverable" where "workstreamId" = '${state.id}'`) === "EN_COURS")
      report.check(advanced, "la pastille du livrable le fait passer de Prévu à En cours", one(`select status from freelance."WorkstreamDeliverable" where "workstreamId" = '${state.id}'`))
      await dropFile(pptxPath, { group: "Lot 1" })
      const chip = deliverableRow().getByRole("link", { name: new RegExp(names.pptx) })
      await chip.waitFor()
      state.fileHref = (await chip.getAttribute("href")) ?? ""
      const response = await context.request.get(`${BASE}${state.fileHref}`)
      const grouped = one(`select "group" || '|' || "fileName" from freelance."WorkstreamDeliverable" where "workstreamId" = '${state.id}'`)
      report.check(grouped === `Lot 1|${names.pptx}`, "le groupe et le fichier changés ensemble sont tous deux enregistrés", grouped)
      report.check(response.status() === 200, "le fichier déposé s'affiche dans la puce de l'emplacement et se télécharge", `${response.status()} ${state.fileHref}`)
      await dropFile(zipPath)
      await screens.toasts().filter({ hasText: "Format refusé" }).first().waitFor()
      await cancelEdit()
      const kept = one(`select "fileName" from freelance."WorkstreamDeliverable" where "workstreamId" = '${state.id}'`)
      report.check(kept === names.pptx, "un fichier zip est refusé avec le message des formats, le livrable garde son fichier", kept)
      await dropFile(fakeDocxPath)
      await screens.toasts().filter({ hasText: "ne correspond pas à son extension" }).first().waitFor()
      await cancelEdit()
      const keptAfterFake = one(`select "fileName" from freelance."WorkstreamDeliverable" where "workstreamId" = '${state.id}'`)
      report.check(keptAfterFake === names.pptx, "un .docx dont les octets sont du texte est refusé, le livrable garde son fichier", keptAfterFake)
      await dropFile(docxPath)
      const docxChip = deliverableRow().getByRole("link", { name: new RegExp(names.docx) })
      await docxChip.waitFor()
      const docxResponse = await context.request.get(`${BASE}${(await docxChip.getAttribute("href")) ?? ""}`)
      const disposition = docxResponse.headers()["content-disposition"] ?? ""
      const docxType = docxResponse.headers()["content-type"] ?? ""
      report.check(
        docxResponse.status() === 200 && disposition.startsWith("attachment") && docxType.includes("wordprocessingml.document") && docxResponse.headers()["x-content-type-options"] === "nosniff",
        "un vrai .docx est accepté (il remplace le .pptx) et se télécharge en pièce jointe, typé par le catalogue",
        `${docxResponse.status()} ${disposition.slice(0, 30)} ${docxType.slice(-40)}`,
      )
    }],
    ["point ouvert", async (report) => {
      await openDetail()
      await addItem("Nouveau point", names.openPoint)
      await detail().locator("li").filter({ hasText: names.openPoint }).waitFor()
      // Rechargement : la pastille de la table lit la base, pas l'état du détail
      await openMission()
      const before = await rowText()
      report.check(/1\s*point ouvert/.test(before), "la table montre la pastille d'un point ouvert", before.slice(0, 160))
      await openDetail()
      const point = detail().locator("li").filter({ hasText: names.openPoint })
      await point.getByRole("checkbox").click()
      await screens.eventually(() => one(`select count(*) from freelance."WorkstreamOpenPoint" where "workstreamId" = '${state.id}' and "resolvedOn" is not null`) === "1")
      await point.hover()
      await point.getByRole("button", { name: /^Modifier / }).click()
      await detail().getByRole("textbox", { name: "Résolution" }).fill(names.resolution)
      await detail().getByRole("button", { name: "Enregistrer", exact: true }).click()
      await screens.toasts().filter({ hasText: "Point mis à jour" }).first().waitFor()
      await detail().getByText(names.resolution).waitFor()
      const checked = await point.getByRole("checkbox").isChecked()
      const saved = one(`select resolution from freelance."WorkstreamOpenPoint" where "workstreamId" = '${state.id}' and "resolvedOn" is not null`)
      report.check(
        checked && saved === names.resolution,
        "le point coché est résolu, barré dans la liste, sa résolution saisie par « Modifier »",
        saved,
      )
      await openMission()
      const after = await rowText()
      report.check(!/point/.test(after), "la pastille des points ouverts a disparu de la table", after.slice(0, 160))
    }],
    ["suppression", async (report) => {
      await openMission()
      await deleteWorkstream()
      await workstreamRow().waitFor({ state: "detached" })
      await showBoard()
      const onBoard = await page.locator("[data-slot=kanban-item]", { hasText: names.workstream }).count()
      report.check(onBoard === 0, "le chantier disparaît de la table et du board", `${onBoard} carte(s)`)
      report.check(workstreamCount() === 0 && deliverableCount() === 0, "le chantier et son livrable sont supprimés en base", `${workstreamCount()} chantier(s), ${deliverableCount()} livrable(s)`)
      const gone = await context.request.get(`${BASE}${state.fileHref}`)
      report.check(gone.status() === 404, "le lien du fichier du livrable ne répond plus", `${gone.status()} sur l'ancien lien`)
    }],
    ["console", async (report) => {
      // Les refus du zip et du faux .docx sont deux 400 voulus de la route de dépôt : le navigateur les journalise, une fois chacun
      const refusal = (error) => error.includes("status of 400") && error.includes("/admin/api/deliverables/")
      const unexpected = errors.filter((error) => !refusal(error))
      report.check(unexpected.length === 0, "aucune erreur de console émise par l'app", sampleErrors(unexpected))
      report.check(errors.length - unexpected.length === 2, "les refus du zip et du faux .docx sont les seuls 400 journalisés, une fois chacun", `${errors.length - unexpected.length} refus journalisé(s)`)
    }],
  ],
  async (report) => {
    // Un chantier qui reste (échec en cours de route) part par l'app, qui supprime aussi les objets R2 de ses livrables
    if (workstreamCount() > 0) {
      try {
        await openMission()
        await deleteWorkstream()
      } catch (error) {
        report.note(`suppression du chantier par l'app impossible : ${String(error).split("\n")[0]}`)
      }
    }
    const leftKeys = sql(
      `select "fileKey" from freelance."WorkstreamDeliverable" where "workstreamId" in (select id from freelance."Workstream" where "opportunityId" = '${ids.opportunity}') and "fileKey" is not null`,
    )
      .split("\n")
      .filter(Boolean)
    // Chantiers et phases d'abord : l'opportunité en restreint la suppression
    sql(`
      delete from freelance."Workstream" where "opportunityId" = '${ids.opportunity}';
      delete from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}';
    `)
    if (leftKeys.length > 0) report.check(false, "aucun objet R2 ne reste sans son livrable", `à retirer du bucket de dev : ${leftKeys.join(", ")}`)
    const purged = purgeCrmLeftovers(prefix)
    const left = purged.left + workstreamCount() + Number(one(`select count(*) from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}'`))
    report.check(left === 0, "aucune ligne du passage ne reste en base", `${purged.removed} retirée(s) en fin de passage`)
    rmSync(files, { recursive: true, force: true })
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
