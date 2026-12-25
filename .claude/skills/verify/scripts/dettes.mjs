// Parcours des dettes : un établissement financier créé sur sa fiche apparaît dans la liste Prêteur, son prêt affiche sa fin,
// une suspension de six mois la recule d'autant, un restant dû s'ajoute en ligne, l'offre en PDF se dépose puis s'ouvre,
// Budget porte la ligne à 0 €, l'établissement lié se refuse à la suppression, puis le prêt (et son fichier du bucket R2 de dev)
// et l'établissement se suppriment.

import {
  BASE, blankPdf, cleanupStage, closeAdmin, flat, frDate, isoDay, one, openAdmin, play, runPrefix, sampleErrors, sql,
} from "./_common.mjs"

const prefix = runPrefix()
const lender = { name: `Globex Banque ${prefix}`, slug: `${prefix}-banque`, type: "Établissement financier" }
const loan = `${prefix} prêt`
const ofLoan = `from finances."Loan" where name like '${prefix}%'`
const ofDocuments = `from finances."LoanDocument" where "loanId" in (select id ${ofLoan})`
const ofCompany = `from freelance."Company" where slug like '${prefix}%'`

// Jour de Paris, celui que l'app lit : toutes les dates du prêt se comptent depuis son mois
const [, month, year] = frDate(new Date()).split("/").map(Number)
const inMonths = (offset, day = 1) => new Date(year, month - 1 + offset, day)
const startedOn = inMonths(-6, 15)
// Un mois passé : le restant dû ajouté aujourd'hui ne tombe jamais à la même date
const balanceOn = inMonths(-1)
// Du 1er de ce mois à la fin du cinquième suivant : six échéances sautées, quel que soit le jour
const suspension = { from: inMonths(0), to: inMonths(6, 0), resumes: inMonths(6) }
// 3 000 € à 250 € par mois : douze échéances depuis le mois du relevé, six de plus après la suspension
const endBefore = inMonths(10)
const endAfter = inMonths(16)
const shortMonth = (date) => date.toLocaleDateString("fr-FR", { month: "short", year: "numeric" })
const longMonth = (date) => date.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })

const session = await openAdmin({ timeout: 60_000 })
const { page, context, errors, screens } = session
const state = { href: "", fileKey: "" }

const count = (of) => Number(one(`select count(*) ${of}`))
const loanRow = () => screens.rows().filter({ hasText: loan })
const rowText = async () => flat((await loanRow().textContent()) ?? "")
const detail = () => page.locator('[role="dialog"][data-state="open"]').filter({ hasText: "Restants dus" })
const form = (title) => page.getByRole("dialog", { name: title, exact: true })
const toast = (text) => screens.toasts().filter({ hasText: text }).first().waitFor()
const fileStatus = async () => (await context.request.get(`${BASE}${state.href}`)).status()

// Indicateurs et table arrivent ensemble, en différé : une vue sans ligne n'a ni table ni champ de recherche
async function openTable(path) {
  await screens.goto(path)
  await screens.rows().or(page.locator('main [data-slot="empty"]:visible')).first().waitFor()
  await page.waitForTimeout(1500)
  if ((await screens.rows().count()) > 0) await screens.search(prefix)
}

async function openDetail() {
  await openTable("/admin/dettes")
  await loanRow().click()
  await detail().waitFor()
  await page.waitForTimeout(600)
}

await play(
  "dettes",
  [
    ["établissement", async (report) => {
      await screens.createCompany(lender)
      report.check(
        count(`${ofCompany} and 'ETABLISSEMENT_FINANCIER' = any(types)`) === 1,
        "l'entreprise est créée avec le type « Établissement financier »",
      )
    }],
    ["saisie", async (report) => {
      await openTable("/admin/dettes")
      await page.getByRole("button", { name: "Nouveau prêt" }).first().click()
      const added = form("Nouveau prêt")
      await added.getByRole("textbox", { name: "Nom", exact: true }).fill(loan)
      await added.getByRole("combobox", { name: "Prêteur", exact: true }).click()
      await page.getByPlaceholder(/^Chercher/).last().fill(lender.name)
      const option = page.getByRole("option", { name: lender.name })
      await option.waitFor()
      report.check((await option.count()) === 1, "son type fait apparaître l'établissement dans la liste Prêteur")
      await option.click()
      const fill = (name, value) => added.getByRole("spinbutton", { name, exact: true }).fill(value)
      await fill("Capital", "9000")
      await screens.pickDay(added.locator('button[id$="-startedOn"]'), startedOn)
      await fill("Restant dû", "3000")
      await screens.pickDay(added.locator('button[id$="-balanceOn"]'), balanceOn)
      await fill("Mensualité", "250")
      await fill("Assurance par mois", "4")
      await fill("Taux annuel (%)", "0")
      await fill("Jour du prélèvement", "10")
      await screens.save(added)
      await toast("Prêt créé")
    }],
    ["fin", async (report) => {
      await openTable("/admin/dettes")
      const row = await rowText()
      report.check(
        ["En cours", "3 000,00 €", "254,00 €", shortMonth(endBefore)].every((part) => row.includes(part)),
        "la ligne montre le restant dû, la mensualité assurance comprise et la fin",
        `attendu ${shortMonth(endBefore)} | ${row}`,
      )
    }],
    ["suspension", async (report) => {
      await openDetail()
      await detail().getByRole("button", { name: "Nouvelle phase" }).click()
      const phase = form("Nouvelle phase")
      await screens.choose(phase, "Nature", "Suspension")
      await screens.pickDay(phase.locator('button[id$="-startsOn"]'), suspension.from)
      await screens.pickDay(phase.locator('button[id$="-endsOn"]'), suspension.to)
      await screens.save(phase)
      await toast("Phase créée")
      await detail().waitFor()
      const phases = sql(`select nature, "startsOn", "endsOn" from finances."LoanPhase" where "loanId" in (select id ${ofLoan}) order by "startsOn"`).split("\n")
      const expected = [
        `AMORTISSEMENT|${isoDay(startedOn)}|${isoDay(inMonths(0, 0))}`,
        `SUSPENSION|${isoDay(suspension.from)}|${isoDay(suspension.to)}`,
        `AMORTISSEMENT|${isoDay(suspension.resumes)}|`,
      ]
      report.check(phases.join() === expected.join(), "la suspension scinde l'amortissement en trois phases", phases.join(" ; "))
      await openTable("/admin/dettes")
      const row = await rowText()
      report.check(
        row.includes("Suspendu") && row.includes(shortMonth(endAfter)),
        "le prêt est suspendu et sa fin recule de six mois",
        `attendu ${shortMonth(endAfter)} | ${row}`,
      )
    }],
    ["restant dû", async (report) => {
      await openDetail()
      await detail().getByRole("spinbutton", { name: "Restant dû", exact: true }).fill("2700")
      await detail().getByRole("button", { name: "Ajouter le restant dû" }).click()
      await toast("Restant dû ajouté")
      await openTable("/admin/dettes")
      const row = await rowText()
      report.check(
        row.includes("2 700,00 €") && count(`from finances."LoanBalance" where "loanId" in (select id ${ofLoan})`) === 2,
        "le restant dû ajouté en ligne remplace celui de la table sans effacer le précédent",
        row,
      )
    }],
    ["document", async (report) => {
      await openDetail()
      await detail().getByRole("button", { name: "Déposer" }).click()
      const deposit = form("Déposer un document")
      await deposit.locator("input[type=file]").setInputFiles({ name: "Offre de prêt.pdf", mimeType: "application/pdf", buffer: await blankPdf() })
      await screens.save(deposit)
      await toast("Document déposé")
      state.fileKey = one(`select "fileKey" ${ofDocuments}`)
      await detail().waitFor()
      state.href = await detail().getByRole("link", { name: "Offre de prêt.pdf" }).getAttribute("href")
      const opened = await context.request.get(`${BASE}${state.href}`)
      report.check(
        opened.status() === 200 && opened.headers()["content-type"] === "application/pdf",
        "le document déposé s'ouvre sous la session",
        `${opened.status()} ${opened.headers()["content-type"]}`,
      )
    }],
    ["budget", async (report) => {
      await openTable("/admin/budget")
      const row = await rowText()
      const resumes = `Reprend en ${longMonth(suspension.resumes)}`
      // Cellule entière : le texte de la ligne porte aussi « 250,00 € », qui contient « 0,00 € »
      const cells = (await loanRow().locator("td").allTextContents()).map(flat)
      report.check(
        row.includes(resumes) && cells.includes("0,00 €"),
        "Budget porte la ligne du prêt, à 0 € jusqu'à la reprise",
        `attendu « ${resumes} » | ${row}`,
      )
    }],
    ["établissement retenu", async (report) => {
      await screens.openList("/admin/entreprises")
      await screens.search(prefix)
      await screens.rows().filter({ hasText: lender.name }).getByRole("button", { name: /^Supprimer/ }).click()
      const confirmation = page.getByRole("alertdialog")
      await confirmation.getByRole("button", { name: "Supprimer", exact: true }).click()
      await confirmation.getByText("Prêts :").waitFor()
      const refusal = flat(await confirmation.innerText())
      report.check(
        refusal.includes(`Prêts : ${loan}.`) && count(ofCompany) === 1,
        "la suppression de l'établissement est refusée et nomme le prêt",
        refusal.slice(0, 200),
      )
      await confirmation.getByRole("button", { name: "Annuler" }).click()
    }],
    ["suppression", async (report) => {
      await screens.deleteRow("/admin/dettes", loan)
      const status = await fileStatus()
      report.check(
        count(ofLoan) === 0 && status === 404,
        "le prêt supprimé sort de la base, son fichier ne répond plus",
        `fichier ${status}`,
      )
      await screens.deleteRow("/admin/entreprises", lender.name)
      report.check(count(ofCompany) === 0, "son établissement se supprime alors")
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    // Par l'écran d'abord : lui seul retire aussi le fichier du bucket
    await stage("prêt du passage", async () => {
      if (count(ofLoan) > 0) await screens.deleteRow("/admin/dettes", loan)
    })
    await stage("fichier du passage", async () => {
      if (state.href === "") return
      const status = await fileStatus()
      const toRemove = status === 404 ? "" : `${status}, à retirer par l'écran Assets : ${state.fileKey}`
      report.check(status === 404, "le fichier déposé ne répond plus", toRemove)
    })
    await stage("lignes du passage", () => {
      const orphans = sql(`select "fileKey" ${ofDocuments}`)
      report.check(orphans === "", "aucun fichier à retirer par l'écran Assets", orphans.replaceAll("\n", ", "))
      // Le prêt d'abord : il restreint la suppression de son établissement
      sql(`delete ${ofLoan}; delete ${ofCompany}`)
      report.check(count(ofLoan) + count(ofCompany) === 0, "aucune ligne du passage ne reste en base")
    })
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
