// Parcours du CRA : deux outils déclarés sur la fiche du client (un validé par Entrée et typé Temps, un saisi sans Entrée,
// resté Autre), puis création du CRA du mois (phase, destinataire, pré-remplissage depuis les chantiers), dépôt d'une capture
// PNG et d'un PDF (un fichier au-dessus du plafond est refusé), export PDF (capture Temps dans le corps, PDF Autre en annexe)
// et date d'envoi. La suppression du CRA emporte ses relevés et leurs
// objets du bucket R2 de dev. Tout porte le préfixe du passage.

import { readFileSync } from "node:fs"
import { PDFDict, PDFDocument, PDFName } from "@cantoo/pdf-lib"
import sharp from "sharp"

import {
  BASE, MAX_FILE_BYTES, MAX_FILE_MEBIBYTES, dayFromNow, factTexts, frDate, isoDay, one, play, runPrefix, sql, purgeCrmLeftovers, openAdmin, closeAdmin, sampleErrors,
} from "./_common.mjs"

const prefix = runPrefix()
const names = {
  client: `Acme ${prefix}`,
  esn: `Globex ${prefix}`,
  opportunity: `${prefix} mission`,
  phase: `${prefix} BDC T1`,
  contact: `${prefix} Contact`,
  contactEmail: `${prefix}-contact@example.com`,
  workstream: `${prefix} Refonte du moteur de recherche`,
  note: "Atelier de cadrage avec l équipe produit",
  epic: "Mesure de charge",
  task: "Rapport de charge",
  openPoint: "Accès à la préproduction",
  toolA: "Timesheet",
  toolB: "Présence",
}
// Ids lisibles sous le préfixe : le client se retrouve par son id dans l'adresse de sa page
const ids = { client: `${prefix}-acme`, esn: `${prefix}-globex`, opportunity: `${prefix}-mission`, contact: `${prefix}-contact` }

// Le mois précédent : entièrement passé, donc toutes ses semaines se pré-remplissent quel que soit le jour du passage
const today = new Date()
const monthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1)
const monthKey = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, "0")}`
const monthName = monthStart.toLocaleDateString("fr-FR", { month: "long" })
const monthLabel = `${monthName} ${monthStart.getFullYear()}`
const monthRegex = new RegExp(monthLabel, "i")
const dayOfMonth = (day) => isoDay(new Date(monthStart.getFullYear(), monthStart.getMonth(), day))
const expectedPdfName = `${monthKey}_Acme-${prefix}_CRA.pdf`

// Fichiers générés en mémoire, rien n'est écrit dans le dépôt (le PDF n'est pas en A4)
const PDF_PAGE = [300, 420]
const A4 = [595, 842]
const png = await sharp({ create: { width: 800, height: 500, channels: 3, background: "#336699" } }).png().toBuffer()
const pdfDocument = await PDFDocument.create()
pdfDocument.addPage(PDF_PAGE)
pdfDocument.addPage(PDF_PAGE)
const pdf = Buffer.from(await pdfDocument.save())
const oversized = Buffer.alloc(MAX_FILE_BYTES + 1)
const upload = {
  png: { name: `${prefix}-timesheet.png`, mimeType: "image/png", buffer: png },
  pdf: { name: `${prefix}-presence.pdf`, mimeType: "application/pdf", buffer: pdf },
  oversized: { name: `${prefix}-trop-lourd.png`, mimeType: "image/png", buffer: oversized },
}

const session = await openAdmin({ timeout: 60_000 })
const { page, context, errors, screens } = session
const state = { id: "" }

const reportRow = () => screens.rows().filter({ hasText: monthRegex })
const rowText = async () => ((await reportRow().textContent()) ?? "").replace(/\s+/g, " ")
const dialogs = () => page.locator('[role="dialog"][data-state="open"]')
const detail = () => dialogs().filter({ hasText: `${names.client} · CRA` }).first()
const detailText = async () => (await detail().innerText()).replace(/\s+/g, " ")
const form = (title) => dialogs().filter({ has: page.getByRole("heading", { name: title }) })
const reportCount = () => Number(one(`select count(*) from freelance."ActivityReport" where "opportunityId" = '${ids.opportunity}'`))
const documentCount = () =>
  Number(one(`select count(*) from freelance."ActivityReportDocument" where "reportId" = '${state.id}'`))

async function openReports(query = "") {
  await screens.goto(`/admin/missions/${ids.client}/cra${query}`)
  // Le détail ouvert par `?detail=` rend la page `aria-hidden` : son titre n'est plus trouvable par rôle
  await (query.includes("detail=")
    ? detail().waitFor()
    : page.getByRole("heading", { level: 1, name: names.client }).waitFor())
  // Hydratation avant le premier clic
  await page.waitForTimeout(1500)
}

// Sélecteur natif d'un relevé : le bouton « Déposer le relevé <outil> » déclenche le clic sur le champ fichier caché
async function depositFile(tool, file) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    detail().getByRole("button", { name: `Déposer le relevé ${tool}` }).click(),
  ])
  await chooser.setFiles(file)
}

async function deleteReport() {
  await reportRow().getByRole("button", { name: /^Supprimer/ }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer", exact: true }).click()
  await screens.toasts().filter({ hasText: "CRA supprimé" }).first().waitFor()
}

await play(
  "cra-mission",
  [
    ["préparation", async (report) => {
      sql(`
        insert into freelance."Company" (id, slug, name, types, sectors, "updatedAt")
          values ('${ids.client}', '${prefix}-acme', '${names.client}', '{CLIENT_FINAL}', '{}', now()),
                 ('${ids.esn}', '${prefix}-globex', '${names.esn}', '{ESN_RECRUTEMENT}', '{}', now());
        insert into freelance."Opportunity" (id, title, status, contract, "clientId", "intermediaryId", "updatedAt")
          values ('${ids.opportunity}', '${names.opportunity}', 'ACCEPTEE', 'FREELANCE', '${ids.client}', '${ids.esn}', now());
        insert into freelance."MissionPhase" (id, label, "startDate", "endDate", "dailyRate", "soldDays", "opportunityId", "contractorId", "updatedAt")
          values ('${prefix}-phase', '${names.phase}', '${isoDay(dayFromNow(-100))}', '${isoDay(dayFromNow(30))}', 600, 60,
                  '${ids.opportunity}', '${ids.esn}', now());
        insert into freelance."Person" (id, name, email, "companyId", "updatedAt")
          values ('${ids.contact}', '${names.contact}', '${names.contactEmail}', '${ids.client}', now());
        insert into freelance."Contact" ("personId", "updatedAt") values ('${ids.contact}', now());
        insert into freelance."Workstream" (id, title, status, priority, types, "takenOn", "opportunityId", "updatedAt")
          values ('${prefix}-ws', '${names.workstream}', 'EN_COURS', 'MOYENNE', '{DEVELOPPEMENT}', '${dayOfMonth(1)}', '${ids.opportunity}', now());
        insert into freelance."WorkstreamNote" (id, date, text, "workstreamId", "updatedAt")
          values ('${prefix}-note', '${dayOfMonth(10)}', '${names.note}', '${prefix}-ws', now());
        insert into freelance."WorkstreamEpic" (id, name, "workstreamId", "updatedAt")
          values ('${prefix}-epic', '${names.epic}', '${prefix}-ws', now());
        insert into freelance."WorkstreamTask" (id, label, "doneOn", "workstreamId", "epicId", "updatedAt")
          values ('${prefix}-task', '${names.task}', '${dayOfMonth(17)}', '${prefix}-ws', '${prefix}-epic', now());
        insert into freelance."WorkstreamOpenPoint" (id, text, "openedOn", "workstreamId", "updatedAt")
          values ('${prefix}-point', '${names.openPoint}', '${dayOfMonth(5)}', '${prefix}-ws', now());
      `)
      const seeded = one(`select count(*) from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}'`)
      report.check(seeded === "1", "client, ESN, mission acceptée, phase, contact et chantier semés", `${names.client} via ${names.esn}, mois ${monthKey}`)
    }],
    ["outils du client", async (report) => {
      await screens.openForm(`/admin/entreprises/${ids.client}`)
      const field = page.getByRole("textbox", { name: "Outils des relevés", exact: true })
      await field.fill(names.toolA)
      await field.press("Enter")
      await page.getByRole("button", { name: `Retirer ${names.toolA}` }).waitFor()
      await page.getByRole("combobox", { name: `Type de ${names.toolA}` }).click()
      await page.getByRole("option", { name: "Temps", exact: true }).click()
      // Le second outil est saisi sans Entrée : il part avec la fiche
      await field.fill(names.toolB)
      await screens.save(page)
      await screens.toasts().filter({ hasText: "Entreprise mise à jour" }).first().waitFor()
      const saved = one(
        `select string_agg(name, ',' order by position) from freelance."CompanyTool" where "companyId" = '${ids.client}'`,
      )
      report.check(saved === `${names.toolA},${names.toolB}`, "deux outils déclarés sur la fiche, l'un validé par Entrée, l'autre saisi sans Entrée, dans l'ordre", saved)
      const kinds = one(
        `select string_agg(kind::text, ',' order by position) from freelance."CompanyTool" where "companyId" = '${ids.client}'`,
      )
      report.check(kinds === "TEMPS,AUTRE", "l'outil validé est typé Temps, celui saisi sans Entrée reste Autre", kinds)
    }],
    ["création et pré-remplissage", async (report) => {
      await openReports()
      const description = await page.getByText(/relevés attendus :/).first().innerText()
      report.check(
        description.includes(`${names.toolA} et ${names.toolB}.`),
        "la card CRA annonce les deux outils attendus",
        description.replace(/\s+/g, " ").slice(0, 160),
      )
      await page.getByRole("button", { name: "Nouveau CRA" }).click()
      const dialog = form("Nouveau CRA")
      await dialog.waitFor()
      await dialog.locator('button[id$="-month"]').click()
      if (monthStart.getFullYear() !== today.getFullYear()) await page.getByRole("button", { name: "Année précédente" }).click()
      await page.getByRole("button", { name: monthLabel, exact: true }).click()
      const phase = await dialog.getByRole("combobox", { name: "Phase", exact: true }).innerText()
      report.check(phase.includes(names.phase), "la phase qui couvre le mois est proposée", phase)
      await dialog.getByRole("spinbutton", { name: "Jours travaillés", exact: true }).fill("12")
      await dialog.getByRole("combobox", { name: "Envoyé à", exact: true }).click()
      await page.getByPlaceholder("Rechercher…").last().fill(names.contact)
      await page.getByRole("option", { name: new RegExp(names.contact) }).first().click()
      // Un clic sur le titre referme la liste sans fermer la modale, ce que ferait Échap
      await dialog.getByRole("heading").first().click()
      await dialog.getByRole("button", { name: "Pré-remplir depuis les chantiers" }).click()
      const content = await dialog.locator('input[name="content"]').inputValue()
      report.check(
        /Semaine \d+ : \d{2} au \d{2}\/\d{2}/.test(content) &&
          content.includes(`${names.workstream} : ${names.note}`) &&
          content.includes(`${names.workstream} · ${names.epic} : ${names.task}`),
        "le pré-remplissage ajoute les semaines du mois avec la note et la tâche cochée du chantier, préfixées de son titre, la tâche de son epic",
        content.replace(/\s+/g, " ").slice(0, 200),
      )
      // Le gabarit porte un seul titre « Points & besoins » (l'éditeur peut l'écrire « &amp; ») : le point s'ajoute dessous, sans second titre
      const headings = content.split("\n").filter((line) => /^# .*Points (&|&amp;) besoins$/.test(line))
      const points = content.slice(content.lastIndexOf("Points "))
      report.check(
        headings.length === 1 && points.includes(names.openPoint),
        "le point ouvert du mois figure sous l'unique titre « Points & besoins »",
        `${headings.length} titre(s) : ${points.replace(/\s+/g, " ").slice(0, 120)}`,
      )
      await screens.save(dialog)
      await screens.toasts().filter({ hasText: "CRA créé" }).first().waitFor()
      await dialog.waitFor({ state: "hidden" })
      await reportRow().waitFor()
      state.id = one(`select id from freelance."ActivityReport" where "opportunityId" = '${ids.opportunity}'`)
      const saved = one(
        `select "month" || '|' || "workedDays" || '|' || coalesce("sentAt"::text, '') || '|' || "phaseId" from freelance."ActivityReport" where id = '${state.id}'`,
      )
      report.check(saved === `${monthKey}-01|12||${prefix}-phase`, "le CRA du mois est enregistré en brouillon sur la phase proposée, 12 jours", saved)
      const row = await rowText()
      const group = (await page.getByRole("row").filter({ hasText: "1 CRA" }).textContent()) ?? ""
      report.check(/1 CRA · 12\sj/.test(group), "les CRA sont regroupés par année, avec leur nombre et leurs jours", group)
      report.check(
        row.includes("Brouillon") && row.includes(`${names.toolA} manquant`) && row.includes(`${names.toolB} manquant`),
        "la table montre « Brouillon » et les deux outils « manquant »",
        row.slice(0, 160),
      )
    }],
    ["relevés", async (report) => {
      await openReports()
      await reportRow().getByText(monthRegex).first().click()
      await detail().waitFor()
      const text = await detailText()
      report.check(text.includes(names.contact) && text.includes("Brouillon"), "le détail du CRA nomme son destinataire et son état", text.slice(0, 160))
      await depositFile(names.toolA, upload.oversized)
      await screens.toasts().filter({ hasText: `Fichier trop volumineux (${MAX_FILE_MEBIBYTES} Mo maximum)` }).first().waitFor()
      report.check(documentCount() === 0, `un fichier de plus de ${MAX_FILE_MEBIBYTES} Mo est refusé avec le message du plafond, rien n'est déposé`, `${documentCount()} relevé(s)`)
      await depositFile(names.toolA, upload.png)
      await screens.eventually(() => documentCount() === 1)
      await detail().getByRole("link", { name: new RegExp(upload.png.name) }).waitFor()
      await depositFile(names.toolB, upload.pdf)
      await screens.eventually(() => documentCount() === 2)
      await detail().getByRole("link", { name: new RegExp(upload.pdf.name) }).waitFor()
      report.check(documentCount() === 2, "la capture PNG et le PDF de deux pages sont déposés, un par outil", `${documentCount()} relevé(s)`)
      const glyphs = await detail().getByRole("img", { name: "Temps", exact: true }).count()
      report.check(glyphs === 1, "le détail montre le glyphe du type Temps devant l'outil typé", `${glyphs} glyphe(s)`)
      const meta = await detail().getByText("2 sur 2").count()
      report.check(meta > 0, "le bloc Relevés du détail compte « 2 sur 2 »", `${meta} occurrence(s)`)
      await openReports()
      const row = await rowText()
      const links = await reportRow().getByRole("link", { name: /Timesheet|Présence/ }).count()
      report.check(links === 2 && !row.includes("manquant"), "la table montre les deux outils en liens, plus aucun « manquant »", row.slice(0, 160))
    }],
    ["export du PDF", async (report) => {
      await openReports(`?detail=${state.id}`)
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        detail().getByRole("link", { name: "Exporter le PDF" }).click(),
      ])
      report.check(download.suggestedFilename() === expectedPdfName, "le fichier exporté porte le nom <AAAA-MM>_<Client>_CRA.pdf", download.suggestedFilename())
      const document = await PDFDocument.load(readFileSync(await download.path()))
      const pages = document.getPages().map((item) => item.getSize())
      const total = pages.length
      const sizeIs = (size, [width, height]) => Math.round(size.width) === width && Math.round(size.height) === height
      const bodyPages = document.getPages().slice(0, total - 2)
      // La capture Temps est une image du corps (XObject d'une page A4), le PDF Autre ses deux pages d'annexe
      const bodyImages = bodyPages.reduce((sum, item) => {
        const xObjects = item.node.Resources()?.lookupMaybe(PDFName.of("XObject"), PDFDict)
        return sum + (xObjects?.values().length ?? 0)
      }, 0)
      report.check(
        bodyPages.length <= 2 && bodyImages === 1 && sizeIs(pages[total - 2], PDF_PAGE) && sizeIs(pages[total - 1], PDF_PAGE) && pages.slice(0, total - 2).every((size) => sizeIs(size, A4)),
        "le PDF porte la capture Temps dans son corps, puis les deux pages du PDF déposé en annexe",
        `${total} page(s) : ${pages.map((size) => `${Math.round(size.width)}x${Math.round(size.height)}`).join(", ")}, ${bodyImages} image(s) dans le corps`,
      )
    }],
    ["date d'envoi", async (report) => {
      await openReports()
      await reportRow().getByRole("button", { name: /^Modifier / }).click()
      const dialog = form(/^Modifier le CRA de/)
      await dialog.waitFor()
      await screens.pickDay(dialog.locator('button[id$="-sentAt"]'), dayFromNow(0))
      await screens.save(dialog)
      await screens.toasts().filter({ hasText: "CRA mis à jour" }).first().waitFor()
      await dialog.waitFor({ state: "hidden" })
      await openReports()
      const row = await rowText()
      const sentAt = one(`select "sentAt" from freelance."ActivityReport" where id = '${state.id}'`)
      report.check(
        sentAt === isoDay(dayFromNow(0)) && !row.includes("Brouillon") && row.includes(frDate(dayFromNow(0))),
        "la table montre la date d'envoi à la place de « Brouillon »",
        row.slice(0, 160),
      )
      await reportRow().getByText(monthRegex).first().click()
      await detail().waitFor()
      const text = await detailText()
      report.check(text.includes("Envoyé le"), "le détail du CRA envoyé dit « Envoyé le … »", text.slice(0, 120))
    }],
    ["total facturé", async (report) => {
      const setSent = (value) => sql(`update freelance."ActivityReport" set "sentAt" = ${value} where id = '${state.id}'`)
      const rateFact = async () => {
        await screens.goto(`/admin/missions/${ids.client}`)
        await page.getByRole("heading", { level: 1, name: names.client }).waitFor()
        return (await factTexts(page)).find((text) => text.startsWith("TJM")) ?? ""
      }
      const sent = await rateFact()
      report.check(/7\s200\s€ facturés/.test(sent), "la carte TJM totalise le facturé d'un CRA envoyé : 12 jours au TJM de la phase", sent)
      setSent("null")
      const draft = await rateFact()
      report.check(!draft.includes("facturés"), "un CRA en brouillon ne compte pas dans le facturé", draft)
    }],
    ["suppression", async (report) => {
      await openReports()
      await deleteReport()
      await reportRow().waitFor({ state: "detached" })
      report.check(reportCount() === 0 && documentCount() === 0, "le CRA et ses relevés sont supprimés en base", `${reportCount()} CRA, ${documentCount()} relevé(s)`)
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    // Un CRA qui reste (échec en cours de route) part par l'app, qui supprime aussi les objets R2 de ses relevés
    if (reportCount() > 0) {
      try {
        await openReports()
        await deleteReport()
      } catch (error) {
        report.note(`suppression du CRA par l'app impossible : ${String(error).split("\n")[0]}`)
      }
    }
    const leftKeys = sql(
      `select "fileKey" from freelance."ActivityReportDocument" where "reportId" in (select id from freelance."ActivityReport" where "opportunityId" = '${ids.opportunity}')`,
    )
      .split("\n")
      .filter(Boolean)
    // CRA, chantiers et phases d'abord : l'opportunité en restreint la suppression, une phase aussi tant qu'un CRA la pointe
    sql(`
      delete from freelance."ActivityReport" where "opportunityId" = '${ids.opportunity}';
      delete from freelance."Workstream" where "opportunityId" = '${ids.opportunity}';
      delete from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}';
    `)
    if (leftKeys.length > 0) report.check(false, "aucun objet R2 ne reste sans son relevé", `à retirer du bucket de dev : ${leftKeys.join(", ")}`)
    const purged = purgeCrmLeftovers(prefix)
    const left =
      purged.left +
      reportCount() +
      Number(one(`select count(*) from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}'`)) +
      Number(one(`select count(*) from freelance."Workstream" where "opportunityId" = '${ids.opportunity}'`)) +
      Number(one(`select count(*) from freelance."CompanyTool" where "companyId" in ('${ids.client}', '${ids.esn}')`))
    report.check(left === 0, "aucune ligne du passage ne reste en base", `${purged.removed} retirée(s) en fin de passage`)
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
