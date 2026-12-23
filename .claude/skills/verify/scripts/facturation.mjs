// Parcours de la facturation : le CRA envoyé du mois précédent est « À établir » dans Clients actifs, sa facture s'enregistre
// avec son PDF depuis cette ligne, se lit dans les vues, les indicateurs, la phase et l'onglet CRA de la mission, prend les taux
// saisis sur la fiche de la société de l'éditeur une fois payée, puis se supprime depuis le Journal avec l'objet de son PDF
// (bucket R2 de dev). Mission semée en SQL sous le préfixe du passage ; le rang de la facture suit le plus haut de la base.

import { randomUUID } from "node:crypto"
import { PDFDocument } from "@cantoo/pdf-lib"

import {
  BASE, cleanupStage, closeAdmin, content, dayFromNow, factTexts, flat, frDate, isoDay, one, openAdmin, play, purgeCrmLeftovers, runPrefix, sampleErrors, sql,
} from "./_common.mjs"

const prefix = runPrefix()
const names = { client: `Acme ${prefix}`, esn: `Globex ${prefix}`, opportunity: `${prefix} mission`, phase: `${prefix} BDC T1` }
const ids = { client: `${prefix}-acme`, esn: `${prefix}-globex`, opportunity: `${prefix}-mission`, phase: randomUUID(), report: randomUUID() }

const today = new Date()
const monthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1)
const month = monthStart.toLocaleDateString("fr-FR", { month: "long" })
const rank = Number(one(`select coalesce(max(substring(number from '-([0-9]+)$')::int), 0) + 1 from freelance."Invoice"`))
const number = `F${isoDay(today).slice(0, 7).replace("-", "")}-${rank}`
// 19 jours à 600 € HT, cotisations arrondies à l'euro (25,8 %), provision au centime (10 %)
const AMOUNTS = { ht: "11 400,00 €", contributions: "2 941,00 €", net: "7 319,00 €" }

const pdfDocument = await PDFDocument.create()
pdfDocument.addPage([300, 420])
const pdf = { name: `${prefix}.pdf`, mimeType: "application/pdf", buffer: Buffer.from(await pdfDocument.save()) }

const session = await openAdmin({ timeout: 60_000 })
const { page, context, errors, screens } = session
const state = { fileKey: "", rateTried: false, indicators: null }

const publisherCompanyId = one(
  `select c.id from freelance."Company" c join "Publisher" p on p."legalEntityId" = c."legalEntityId" limit 1`,
)
const invoiceCount = () => Number(one(`select count(*) from freelance."Invoice" where "opportunityId" = '${ids.opportunity}'`))
const missionRow = () => screens.rows().filter({ hasText: names.esn })
const invoiceRow = () => screens.rows().filter({ hasText: number })
const groupRow = () => screens.rows().filter({ hasText: `${names.client}- ` })
const rowText = async (row) => flat((await row.textContent()) ?? "")
const euros = (text) => Number((/([\d\s]+,\d{2})\s€/.exec(text)?.[1] ?? "NaN").replace(/\s/g, "").replace(",", "."))
const assetStatus = async (route) => (await context.request.get(`${BASE}${route}/${state.fileKey}`)).status()

async function openBilling(view = "") {
  await screens.openList(`/admin/facturation${view}`)
}

async function indicators() {
  const texts = await factTexts(page)
  const read = (label) => euros(texts.find((text) => text.startsWith(label)) ?? "")
  return { billed: read("Total HT"), collected: read("Encaissé"), pending: read("En attente") }
}

const rose = (before, after, key) => Math.round((after[key] - before[key]) * 100) / 100

async function deleteInvoice() {
  await openBilling()
  await screens.search(number)
  await invoiceRow().getByRole("button", { name: `Supprimer ${number}` }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer", exact: true }).click()
  await screens.toasts().filter({ hasText: "Facture supprimée" }).first().waitFor()
}

async function openReports() {
  await screens.goto(`/admin/missions/${ids.client}/cra`)
  await page.getByRole("heading", { level: 1, name: names.client }).waitFor()
  await page.waitForTimeout(1500)
}

// L'étape des taux a vérifié qu'aucun ne prenait effet aujourd'hui : celui qui s'y trouve ensuite est le sien, même après un échec
const ratesOfToday = () => Number(one(`select count(*) from freelance."AccountingRate" where "validFrom" = '${isoDay(today)}'`))
const purgeRate = () => sql(`delete from freelance."AccountingRate" where "validFrom" = '${isoDay(today)}'`)

await play(
  "facturation",
  [
    ["préparation", async (report) => {
      sql(`
        insert into freelance."Company" (id, slug, name, types, sectors, "updatedAt")
          values ('${ids.client}', '${prefix}-acme', '${names.client}', '{CLIENT_FINAL}', '{}', now()),
                 ('${ids.esn}', '${prefix}-globex', '${names.esn}', '{ESN_RECRUTEMENT}', '{}', now());
        insert into freelance."Opportunity" (id, title, status, contract, "clientId", "intermediaryId", "updatedAt")
          values ('${ids.opportunity}', '${names.opportunity}', 'ACCEPTEE', 'FREELANCE', '${ids.client}', '${ids.esn}', now());
        insert into freelance."MissionPhase" (id, label, "startDate", "endDate", "dailyRate", "soldDays", "opportunityId", "contractorId", "updatedAt")
          values ('${ids.phase}', '${names.phase}', '${isoDay(monthStart)}', '${isoDay(dayFromNow(30))}', 600, 60, '${ids.opportunity}', '${ids.esn}', now());
        insert into freelance."ActivityReport" (id, month, "workedDays", "sentAt", "opportunityId", "phaseId", "updatedAt")
          values ('${ids.report}', '${isoDay(monthStart)}', 19, '${isoDay(today)}', '${ids.opportunity}', '${ids.phase}', now());
      `)
      report.check(publisherCompanyId !== "", "la base a la fiche de la société de l'éditeur")
    }],
    ["CRA à facturer", async (report) => {
      await screens.goto("/admin/tags")
      await page.waitForTimeout(1500)
      await page.getByRole("link", { name: "Facturation", exact: true }).first().click()
      await page.waitForURL(`${BASE}/admin/facturation/clients-actifs`)
      await missionRow().waitFor()
      await page.waitForTimeout(1500)
      state.indicators = await indicators()
      const row = await rowText(missionRow())
      report.check(
        [names.client, "À établir", "19 j", "600 €", AMOUNTS.ht].every((text) => row.includes(text)),
        "le menu ouvre Clients actifs, le CRA envoyé y est « À établir » avec son HT estimé",
        row,
      )
      report.check((await rowText(groupRow())).endsWith("À établir"), "son groupe, sans facture, dit « À établir »", await rowText(groupRow()))
    }],
    ["enregistrement", async (report) => {
      await missionRow().click()
      const form = screens.dialog()
      await form.getByRole("heading", { name: "Nouvelle facture" }).waitFor()
      const mission = flat(await form.innerText())
      const quantity = await form.getByRole("spinbutton", { name: "Quantité", exact: true }).inputValue()
      const rate = await form.getByRole("spinbutton", { name: "TJM", exact: true }).inputValue()
      report.check(
        mission.includes(`Facturer le CRA ${/^[ao]/.test(month) ? "d'" : "de "}${month} ${monthStart.getFullYear()} (19 j) pour ${names.client} via ${names.esn}.`) && quantity === "19" && rate === "600",
        "le formulaire nomme ce CRA dans sa description, jours et TJM repris",
        `${mission.slice(0, 120)}, ${quantity} j, ${rate} €`,
      )
      await form.getByRole("textbox", { name: "N° de facture", exact: true }).fill(number)
      await screens.pickDay(form.locator('button[id$="-issuedOn"]'), today)
      await form.locator("input[type=file]").setInputFiles(pdf)
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Facture créée" }).first().waitFor()
      await invoiceRow().waitFor()
      const row = await rowText(invoiceRow())
      const group = await rowText(groupRow())
      report.check(row.includes("En attente") && (await missionRow().count()) === 1, "la ligne est devenue la facture, en attente de paiement", row)
      report.check(group.endsWith(`1 facture · ${AMOUNTS.ht} HT`), "le groupe compte la facture et son HT", group)
      const after = await indicators()
      report.check(
        rose(state.indicators, after, "billed") === 11400 && rose(state.indicators, after, "pending") === 11400,
        "Total HT et En attente montent du HT de la facture",
        `${rose(state.indicators, after, "billed")} et ${rose(state.indicators, after, "pending")}`,
      )
      state.fileKey = one(`select "fileKey" from freelance."Invoice" where "opportunityId" = '${ids.opportunity}'`)
      const [guarded, open] = [await assetStatus("/admin/api/assets"), await assetStatus("/api/assets")]
      report.check(guarded === 200 && open === 404, "le PDF se lit par la seule route de l'admin", `admin ${guarded}, publique ${open}`)
    }],
    ["mission", async (report) => {
      await screens.goto(`/admin/missions/${ids.client}`)
      await page.getByRole("heading", { level: 1, name: names.client }).waitFor()
      const rate = (await factTexts(page)).find((text) => text.startsWith("TJM")) ?? ""
      report.check(/11\s400\s€ facturés/.test(rate), "la carte TJM totalise la facture", rate)
      const phase = screens.rows().filter({ hasText: names.phase })
      report.check((await phase.getByRole("link", { name: number }).count()) === 1, "la phase porte le numéro de la facture")
      await openReports()
      await screens.rows().getByRole("link", { name: number }).click()
      await page.waitForURL(/\/admin\/facturation\?detail=/)
      await screens.dialog().waitFor()
      const detail = flat(await screens.dialog().innerText())
      report.check(
        detail.includes(`${names.client} (${names.esn})`) && detail.includes(AMOUNTS.ht),
        "le numéro de l'onglet CRA ouvre le détail de la facture dans le Journal",
        detail.slice(0, 160),
      )
    }],
    ["taux et paiement", async (report) => {
      if (ratesOfToday() > 0) {
        report.note("un taux prend déjà effet aujourd'hui : saisie du taux non jouée")
        return
      }
      await screens.openForm(`/admin/entreprises/${publisherCompanyId}`)
      await page.getByRole("button", { name: "Nouveau taux" }).click()
      const rateForm = screens.dialog()
      await screens.pickDay(rateForm.locator('button[id$="-validFrom"]'), today)
      await rateForm.getByRole("spinbutton", { name: "Taux de cotisations", exact: true }).fill("25.8")
      await rateForm.getByRole("spinbutton", { name: "Taux de provision", exact: true }).fill("10")
      state.rateTried = true
      await screens.save(rateForm)
      await screens.toasts().filter({ hasText: "Taux créé" }).first().waitFor()
      const line = await rowText(content(page).getByRole("row").filter({ hasText: frDate(today) }).filter({ visible: true }).first())
      report.check(line.includes("25,8 %") && line.includes("10 %"), "la fiche de la société liste le taux saisi", line)

      await openBilling("/en-attente")
      await screens.search(number)
      await invoiceRow().click()
      await screens.dialog().getByRole("button", { name: "Modifier" }).click()
      const form = page.locator('[role="dialog"][data-state="open"]').filter({ hasText: `Modifier ${number}` })
      await form.waitFor()
      await screens.pickDay(form.locator('button[id$="-paidOn"]'), today)
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Facture mise à jour" }).first().waitFor()
      await invoiceRow().waitFor({ state: "detached" })
      report.check(true, "payée, la facture quitte En attente de paiement")

      await openBilling("/annee")
      await screens.search(number)
      const row = await rowText(invoiceRow())
      report.check(
        ["Payée", AMOUNTS.contributions, AMOUNTS.net].every((text) => row.includes(text)),
        "payée, la facture prend les cotisations et le net réel du taux en vigueur",
        row,
      )
      const totals = flat((await page.locator("tfoot:visible").textContent()) ?? "")
      report.check(totals.startsWith("Total") && totals.includes(AMOUNTS.net), "le pied somme la liste filtrée", totals)

      await screens.openForm(`/admin/entreprises/${publisherCompanyId}`)
      await page.getByRole("button", { name: `Supprimer ${frDate(today)}` }).click()
      await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer", exact: true }).click()
      await screens.toasts().filter({ hasText: "Taux supprimé" }).first().waitFor()
      report.check(ratesOfToday() === 0, "le taux se supprime depuis la fiche")
    }],
    ["suppression", async (report) => {
      await deleteInvoice()
      report.check(invoiceCount() === 0, "la facture est supprimée en base")
      const gone = await assetStatus("/admin/api/assets")
      report.check(gone === 404, "son PDF part avec elle", `${gone}`)
      await openReports()
      await screens.rows().getByRole("button", { name: /Facturer/ }).click()
      await screens.dialog().getByRole("heading", { name: "Nouvelle facture" }).waitFor()
      report.check(true, "le CRA redevient à facturer depuis la mission")
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    // La facture part par l'app, qui supprime aussi l'objet R2 de son PDF
    if (invoiceCount() > 0) await stage("suppression de la facture", deleteInvoice)
    if (invoiceCount() > 0) report.check(false, "aucun objet R2 ne reste sans sa facture", `à retirer du bucket de dev : ${state.fileKey}`)
    await stage("lignes du passage", () => {
      if (state.rateTried) purgeRate()
      // L'opportunité restreint la suppression de la facture, du CRA et de la phase
      sql(`
        delete from freelance."Invoice" where "opportunityId" = '${ids.opportunity}';
        delete from freelance."ActivityReport" where "opportunityId" = '${ids.opportunity}';
        delete from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}';
      `)
      const { removed, left } = purgeCrmLeftovers(prefix)
      report.check(left + invoiceCount() === 0, "aucune ligne du passage ne reste en base", `${removed} retirée(s) en fin de passage`)
    })
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
