// Parcours des déclarations : une facture encaissée fait naître son mois dans la vue URSSAF, dont les montants se lisent dans le
// détail. Le mois se déclare avec son justificatif (bucket R2 de dev), signale l'écart d'une facture modifiée ensuite, se règle puis
// s'efface avec son fichier. Dans la vue TVA, la TVA déductible d'une CA3 se déduit de l'à reverser, puis la CA3 se supprime.
// Le mois joué précède toute facture payée, toute déclaration et tout taux de la base : aucune fiche réelle n'est touchée, aucun
// montant réel ne change.

import { randomUUID } from "node:crypto"
import { PDFDocument } from "@cantoo/pdf-lib"

import {
  BASE, cleanupStage, closeAdmin, flat, isoDay, one, openAdmin, play, purgeCrmLeftovers, runPrefix, sampleErrors, sql,
} from "./_common.mjs"

const prefix = runPrefix()
const ids = {
  client: `${prefix}-acme`, esn: `${prefix}-globex`, opportunity: `${prefix}-mission`, phase: randomUUID(), rate: randomUUID(), vat: randomUUID(),
}

const today = new Date()
const firstUsed = one(`
  select min(day)::text from (
    select min("paidOn") as day from freelance."Invoice"
    union all select min(month) from freelance."UrssafDeclaration"
    union all select min("periodStart") from freelance."VatDeclaration"
    union all select min("validFrom") from freelance."AccountingRate"
  ) used
`)
const [year, monthIndex] = firstUsed
  ? [Number(firstUsed.slice(0, 4)), Number(firstUsed.slice(5, 7)) - 1]
  : [today.getFullYear(), today.getMonth()]
const monthStart = new Date(year, monthIndex - 1, 1)
const monthEnd = new Date(year, monthIndex, 0)
const paidOn = new Date(year, monthIndex - 1, 12)
const month = monthStart.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })
const ofMonth = /^[ao]/.test(month) ? `d'${month}` : `de ${month}`
const title = month[0].toUpperCase() + month.slice(1)
const rank = Number(one(`select coalesce(max(substring(number from '-([0-9]+)$')::int), 0) + 1 from freelance."Invoice"`))
const number = `F${isoDay(monthStart).slice(0, 7).replace("-", "")}-${rank}`
// 19 jours à 600 € HT, cotisations à 25,8 %, TVA à 20 %
const AMOUNTS = { revenue: "11 400 €", contributions: "2 941 €", base: "11 400,00 €", collected: "2 280,00 €", payable: "2 080,00 €" }

const pdfDocument = await PDFDocument.create()
pdfDocument.addPage([300, 420])
const pdf = { name: `${prefix}.pdf`, mimeType: "application/pdf", buffer: Buffer.from(await pdfDocument.save()) }

const session = await openAdmin({ timeout: 60_000 })
const { page, context, errors, screens } = session
const state = { fileKey: "", view: "urssaf" }

// Le régime de l'éditeur peut couvrir le mois d'une CA12 ou d'une CA3 trimestrielle, qui lient la même facture
const row = () => {
  const linked = screens.rows().filter({ hasText: number })
  return state.view === "tva" ? linked.filter({ hasText: "CA3 mensuelle" }) : linked
}
const rowText = async () => flat((await row().textContent()) ?? "")
const assetStatus = async (route) => (await context.request.get(`${BASE}${route}/${state.fileKey}`)).status()
const ofPeriod = `from freelance."UrssafDeclaration" where month = '${isoDay(monthStart)}'`
const declared = () => Number(one(`select count(*) ${ofPeriod}`)) > 0

async function openView(view) {
  state.view = view
  await screens.openList(`/admin/declarations/${view}`)
  await screens.search(number)
  await row().waitFor()
}

// Le clic d'une ligne ouvre la vue détail, « Modifier » son formulaire
async function openPeriodForm() {
  await row().click()
  await screens.dialog().getByRole("button", { name: "Modifier" }).click()
  const form = page.locator('[role="dialog"][data-state="open"]').filter({ hasText: `Modifier ${month}` })
  await form.waitFor()
  return form
}

async function savePeriod(form) {
  await screens.save(form)
  await screens.toasts().filter({ hasText: "Déclaration mise à jour" }).first().waitFor()
  await form.waitFor({ state: "detached" })
}

async function clearPeriod(confirmLabel) {
  await row().getByRole("button", { name: `Effacer la déclaration ${month}` }).click()
  const confirmation = page.getByRole("alertdialog")
  const text = flat(await confirmation.innerText())
  await confirmation.getByRole("button", { name: confirmLabel }).click()
  await screens.toasts().filter({ hasText: "Déclaration effacée" }).first().waitFor()
  return text
}

await play(
  "declarations",
  [
    ["préparation", async () => {
      sql(`
        insert into freelance."Company" (id, slug, name, types, sectors, "updatedAt")
          values ('${ids.client}', '${prefix}-acme', 'Acme ${prefix}', '{CLIENT_FINAL}', '{}', now()),
                 ('${ids.esn}', '${prefix}-globex', 'Globex ${prefix}', '{ESN_RECRUTEMENT}', '{}', now());
        insert into freelance."Opportunity" (id, title, status, contract, "clientId", "intermediaryId", "updatedAt")
          values ('${ids.opportunity}', '${prefix} mission', 'ACCEPTEE', 'FREELANCE', '${ids.client}', '${ids.esn}', now());
        insert into freelance."MissionPhase" (id, label, "startDate", "endDate", "dailyRate", "soldDays", "opportunityId", "contractorId", "updatedAt")
          values ('${ids.phase}', '${prefix} BDC T1', '${isoDay(monthStart)}', '${isoDay(monthEnd)}', 600, 60, '${ids.opportunity}', '${ids.esn}', now());
        insert into freelance."Invoice" (id, "opportunityId", "phaseId", "contractorId", month, number, "issuedOn", "paidOn", unit, quantity, "dailyRate", "vatRateBp", "updatedAt")
          values ('${randomUUID()}', '${ids.opportunity}', '${ids.phase}', '${ids.esn}', '${isoDay(monthStart)}', '${number}', '${isoDay(monthStart)}', '${isoDay(paidOn)}', 'JOUR', 19, 600, 2000, now());
        insert into freelance."AccountingRate" (id, "validFrom", "contributionRateBp", "withAcre", "taxProvisionRateBp", "publisherId", "updatedAt")
          select '${ids.rate}', '${isoDay(monthStart)}', 2580, false, 1000, p.id, now()
            from "Publisher" p join freelance."Company" c on c."legalEntityId" = p."legalEntityId" limit 1;
        insert into freelance."VatDeclaration" (id, kind, "periodStart", "periodEnd", "updatedAt")
          values ('${ids.vat}', 'CA3_MENSUELLE', '${isoDay(monthStart)}', '${isoDay(monthEnd)}', now());
      `)
    }],
    ["mois à déclarer", async (report) => {
      await screens.goto("/admin/tags")
      await page.waitForTimeout(1500)
      await page.getByRole("link", { name: "Déclarations", exact: true }).first().click()
      await page.waitForURL(`${BASE}/admin/declarations/urssaf`)
      await page.waitForTimeout(1500)
      await screens.search(number)
      const text = await rowText()
      report.check(
        [title, AMOUNTS.revenue, AMOUNTS.contributions].every((part) => text.includes(part)) && /À déclarer|En retard/.test(text),
        "le menu ouvre l'URSSAF, le mois de la facture encaissée y est à déclarer avec son CA et ses cotisations",
        text,
      )
      await row().click()
      const detail = flat(await screens.dialog().innerText())
      report.check(
        [title, "Déclaration URSSAF", AMOUNTS.revenue, AMOUNTS.contributions, number].every((part) => detail.includes(part)),
        "la vue détail donne les montants à reporter et la facture liée",
        detail.slice(0, 200),
      )
      await page.keyboard.press("Escape")
      await screens.dialog().waitFor({ state: "detached" })
    }],
    ["déclaration", async (report) => {
      const form = await openPeriodForm()
      const text = flat(await form.innerText())
      report.check(text.includes(`Modifier la déclaration URSSAF ${ofMonth}.`), "le formulaire nomme le mois", text.slice(0, 120))
      await screens.pickDay(form.locator('button[id$="-debitedOn"]'), today)
      await screens.save(form)
      await form.getByText("Saisissez d'abord la date de déclaration").waitFor()
      report.check(!declared(), "un prélèvement sans déclaration est refusé sous son champ, rien n'est écrit")
      await page.keyboard.press("Escape")
      await form.waitFor({ state: "detached" })

      const retry = await openPeriodForm()
      await screens.pickDay(retry.locator('button[id$="-declaredOn"]'), today)
      await retry.locator("input[type=file]").setInputFiles(pdf)
      await savePeriod(retry)
      await row().filter({ hasText: "Déclarée" }).waitFor()
      state.fileKey = one(`select "fileKey" ${ofPeriod}`)
      const [guarded, open] = [await assetStatus("/admin/api/assets"), await assetStatus("/api/assets")]
      report.check(guarded === 200 && open === 404, "le mois est « Déclarée », son justificatif se lit par la seule route de l'admin", `admin ${guarded}, publique ${open}`)
    }],
    ["écart et prélèvement", async (report) => {
      sql(`update freelance."Invoice" set quantity = 20 where "opportunityId" = '${ids.opportunity}'`)
      await openView("urssaf")
      const label = flat((await row().locator('[aria-label^="Déclaré :"]').getAttribute("aria-label")) ?? "")
      const text = await rowText()
      report.check(
        label === `Déclaré : ${AMOUNTS.revenue}. Factures actuelles : 12 000 €.` && text.includes(AMOUNTS.revenue),
        "une facture modifiée après coup signale l'écart, le montant déclaré reste",
        label,
      )
      const form = await openPeriodForm()
      await screens.pickDay(form.locator('button[id$="-debitedOn"]'), today)
      await savePeriod(form)
      await row().filter({ hasText: "Prélevée" }).waitFor()
      report.check(true, "la date de prélèvement passe le mois à « Prélevée »")
      sql(`update freelance."Invoice" set quantity = 19 where "opportunityId" = '${ids.opportunity}'`)
    }],
    ["TVA déductible", async (report) => {
      await openView("tva")
      const before = await rowText()
      report.check(
        ["CA3 mensuelle", AMOUNTS.base, AMOUNTS.collected].every((part) => before.includes(part)),
        "la CA3 du mois porte la base et la TVA collectée de la facture",
        before,
      )
      const form = await openPeriodForm()
      await form.getByRole("spinbutton", { name: "Déductible", exact: true }).fill("200")
      const help = flat(await form.innerText())
      report.check(help.includes("À reverser : 2 080 €"), "l'à reverser se recalcule pendant la saisie", /À reverser[^€]*€/.exec(help)?.[0] ?? "absent")
      await savePeriod(form)
      await row().filter({ hasText: /2\s080,00/ }).waitFor()
      const after = await rowText()
      report.check(after.includes(AMOUNTS.payable), "la ligne montre l'à reverser après déduction", after)
    }],
    ["effacement", async (report) => {
      await clearPeriod(/^(Supprimer|Effacer)$/)
      const vatLeft = one(`select count(*) from freelance."VatDeclaration" where id = '${ids.vat}'`)
      report.check(vatLeft === "0", "la fiche de la CA3 est effacée en base")

      await openView("urssaf")
      const text = await clearPeriod("Effacer")
      report.check(
        text.includes(`Effacer la déclaration « ${month} » ?`) && text.includes("La période reste"),
        "la confirmation dit que la période reste",
        text.slice(0, 160),
      )
      await row().filter({ hasText: /À déclarer|En retard/ }).waitFor()
      const gone = await assetStatus("/admin/api/assets")
      report.check(!declared() && gone === 404, "le mois redevient à déclarer, son justificatif part avec sa fiche", `${gone}`)
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    // La fiche part par l'app, qui supprime aussi l'objet R2 de son justificatif
    if (declared()) {
      await stage("effacement de la déclaration", async () => {
        await openView("urssaf")
        await clearPeriod("Effacer")
      })
    }
    if (declared()) report.check(false, "aucun objet R2 ne reste sans sa déclaration", `à retirer du bucket de dev : ${state.fileKey}`)
    await stage("lignes du passage", () => {
      // L'opportunité restreint la suppression de la facture et de la phase
      sql(`
        delete ${ofPeriod};
        delete from freelance."VatDeclaration" where id = '${ids.vat}';
        delete from freelance."AccountingRate" where id = '${ids.rate}';
        delete from freelance."Invoice" where "opportunityId" = '${ids.opportunity}';
        delete from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}';
      `)
      const { removed, left } = purgeCrmLeftovers(prefix)
      report.check(left === 0, "aucune ligne du passage ne reste en base", `${removed} retirée(s) en fin de passage`)
    })
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
