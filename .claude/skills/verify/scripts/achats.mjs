// Parcours des achats : un achat saisi avec sa facture (bucket R2 de dev) rejoint la CA3 de sa période, que son badge ouvre
// et qui ramène à lui. La période déclarée, il est « Récupérée » ; la déclaration effacée, il redevient « À récupérer », puis
// se supprime avec son fichier. La période jouée est la dernière CA3 terminée et sans fiche du régime de l'éditeur : la
// déclaration du passage y rattache aussi les achats en attente que cette période compte, que son effacement relâche.

import {
  BASE, blankPdf, cleanupStage, closeAdmin, flat, isoDay, one, openAdmin, play, runPrefix, sampleErrors, sql,
} from "./_common.mjs"

const prefix = runPrefix()
const supplier = `Acme ${prefix}`
const label = `${prefix} écran`
const today = new Date()
const ofRun = `from freelance."Purchase" where supplier = '${supplier}'`

const pdf = { name: `${prefix}.pdf`, mimeType: "application/pdf", buffer: await blankPdf() }

const session = await openAdmin({ timeout: 60_000 })
const { page, context, errors, screens } = session
const state = { period: null, periodLabel: "", fileKey: "" }

// Calculée depuis le régime : un mois écrit en dur vieillirait
function openVatPeriod() {
  const [since, regime, regimeSince, frequency] = one(
    `select "vatLiableSince", "vatRegime", "vatRegimeSince", "vatReturnFrequency" from "Publisher" limit 1`,
  ).split("|")
  if (!since || regime !== "REEL_NORMAL" || !frequency) return null

  const start = regimeSince > since ? regimeSince : since
  const months = frequency === "MENSUELLE" ? 1 : 3
  const current = today.getMonth() - (today.getMonth() % months)
  for (let back = 1; back <= 12; back += 1) {
    const periodStart = new Date(today.getFullYear(), current - back * months, 1)
    const periodEnd = new Date(today.getFullYear(), current - (back - 1) * months, 0)
    if (isoDay(periodEnd) < start) return null
    // Une fiche qui chevauche la période, quel que soit son type, pourrait prendre l'achat à sa place
    const records = one(
      `select count(*) from freelance."VatDeclaration" where kind <> 'ACOMPTE_3514'
        and "periodStart" <= '${isoDay(periodEnd)}' and "periodEnd" >= '${isoDay(periodStart)}'`,
    )
    if (records === "0") return { kind: `CA3_${frequency}`, periodStart, periodEnd }
  }
  return null
}

// La fiche de la période jouée : absente au départ, elle ne peut être que celle du passage
const ofPeriod = () =>
  `from freelance."VatDeclaration" where kind = '${state.period.kind}' and "periodStart" = '${isoDay(state.period.periodStart)}'`
const recordCount = () => (state.period ? Number(one(`select count(*) ${ofPeriod()}`)) : 0)
const purchaseCount = () => Number(one(`select count(*) ${ofRun}`))
const attachedTo = () => one(`select "vatDeclarationId" ${ofRun}`)

const purchaseRow = () => screens.rows().filter({ hasText: supplier })
const periodRow = () => screens.rows().filter({ hasText: state.periodLabel }).filter({ hasText: "CA3" })
const rowText = async (row) => flat((await row.textContent()) ?? "")
const assetStatus = async (route) => (await context.request.get(`${BASE}${route}/${state.fileKey}`)).status()

async function openPurchases() {
  await screens.openList("/admin/achats")
  await screens.search(prefix)
  await purchaseRow().waitFor()
}

async function openVatReturns() {
  await screens.openList("/admin/declarations/tva")
  await screens.search(state.periodLabel)
  await periodRow().waitFor()
}

async function deletePurchase() {
  await openPurchases()
  await purchaseRow().getByRole("button", { name: `Supprimer ${label}` }).click()
  const confirmation = page.getByRole("alertdialog")
  const text = flat(await confirmation.innerText())
  await confirmation.getByRole("button", { name: "Supprimer", exact: true }).click()
  await screens.toasts().filter({ hasText: "Achat supprimé" }).first().waitFor()
  return text
}

await play(
  "achats",
  [
    ["préparation", async () => {
      state.period = openVatPeriod()
      if (!state.period) throw new Error("aucune période de CA3 terminée et sans fiche : régime du seed attendu (just db-seed)")
    }],
    ["saisie", async (report) => {
      await screens.goto("/admin/tags")
      await page.waitForTimeout(1500)
      await page.getByRole("link", { name: "Achats", exact: true }).first().click()
      await page.waitForURL(`${BASE}/admin/achats`)
      await page.waitForTimeout(1500)
      await page.getByRole("button", { name: "Nouvel achat" }).first().click()
      const form = page.locator('[role="dialog"][data-state="open"]').filter({ hasText: "Nouvel achat" })
      await form.getByRole("textbox", { name: "Objet", exact: true }).fill(label)
      await form.getByRole("textbox", { name: "Fournisseur", exact: true }).fill(supplier)
      await form.getByRole("textbox", { name: "N° de facture", exact: true }).fill(`${prefix}-1`)
      await form.getByRole("spinbutton", { name: "Total HT", exact: true }).fill("1000")
      await form.getByRole("spinbutton", { name: "Montant de TVA", exact: true }).fill("200")
      await screens.pickDay(form.locator('button[id$="-issuedOn"]'), state.period.periodEnd)
      await screens.pickDay(form.locator('button[id$="-paidOn"]'), state.period.periodEnd)
      await form.locator("input[type=file]").setInputFiles(pdf)
      const help = flat(await form.innerText())
      report.check(
        help.includes("TTC : 1 200,00 €") && help.includes("TVA récupérable : 200,00 €"),
        "le TTC et la TVA récupérable se lisent pendant la saisie",
        `${/TTC : [^€]*€/.exec(help)?.[0] ?? "TTC absent"}, ${/TVA récupérable : [^€]*€/.exec(help)?.[0] ?? "récupérable absente"}`,
      )
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Achat créé" }).first().waitFor()
      await screens.search(prefix)
      await purchaseRow().waitFor()
      const row = await rowText(purchaseRow())
      report.check(row.includes("À récupérer"), "l'achat saisi est « À récupérer » dans la liste", row)
      state.fileKey = one(`select "fileKey" ${ofRun}`)
      const [guarded, open] = [await assetStatus("/admin/api/assets"), await assetStatus("/api/assets")]
      report.check(
        state.fileKey.startsWith("freelance/comptabilite/achats/") && guarded === 200 && open === 404,
        "sa facture est rangée chez les achats et se lit par la seule route de l'admin",
        `admin ${guarded}, publique ${open}`,
      )
    }],
    ["période", async (report) => {
      const badge = purchaseRow().locator('a[href*="/admin/declarations/tva"]')
      state.periodLabel = flat(await badge.innerText()).trim()
      const key = `vat:${state.period.kind}:${isoDay(state.period.periodStart)}`
      const href = decodeURIComponent((await badge.getAttribute("href")) ?? "")
      report.check(href.endsWith(key), "son badge nomme la CA3 de la période de son paiement", `${state.periodLabel} : ${href}`)
      await badge.click()
      await page.waitForURL((url) => url.pathname === "/admin/declarations/tva")
      await screens.dialog().waitFor()
      const detail = flat(await screens.dialog().innerText())
      report.check(
        [state.periodLabel, "Achats liés", label].every((part) => detail.includes(part)) && /À DÉCLARER|EN RETARD/i.test(detail),
        "le badge ouvre la vue détail de la CA3, l'achat dans ses achats liés",
        detail.slice(0, 200),
      )
      await screens.dialog().getByRole("link", { name: label, exact: true }).click()
      await page.waitForURL((url) => url.pathname === "/admin/achats")
      await screens.dialog().filter({ hasText: supplier }).waitFor()
      const purchase = flat(await screens.dialog().innerText())
      report.check(
        purchase.includes(label) && purchase.includes(state.periodLabel) && /À RÉCUPÉRER/i.test(purchase),
        "l'achat lié de la CA3 ramène à sa vue détail",
        purchase.slice(0, 200),
      )
    }],
    ["déclaration", async (report) => {
      await openVatReturns()
      await periodRow().getByRole("button", { name: /^Modifier la déclaration de TVA/ }).click()
      const form = page.locator('[role="dialog"][data-state="open"]').filter({ hasText: "Autre TVA déductible" })
      await screens.pickDay(form.locator('button[id$="-declaredOn"]'), today)
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Déclaration mise à jour" }).first().waitFor()
      await periodRow().filter({ hasText: "Déclarée" }).waitFor()
      const record = one(`select id ${ofPeriod()}`)
      report.check(record !== "" && attachedTo() === record, "la CA3 déclarée garde l'achat rattaché à sa fiche")
      await openPurchases()
      const row = await rowText(purchaseRow())
      report.check(row.includes("Récupérée") && row.includes(state.periodLabel), "l'achat est « Récupérée » sur sa période", row)
    }],
    ["effacement", async (report) => {
      await openVatReturns()
      await periodRow().getByRole("button", { name: `Effacer la déclaration ${state.periodLabel}` }).click()
      const confirmation = page.getByRole("alertdialog")
      const text = flat(await confirmation.innerText())
      report.check(text.includes("Les achats liés repassent « à récupérer »."), "la confirmation dit que les achats sont relâchés", text.slice(0, 200))
      await confirmation.getByRole("button", { name: "Effacer", exact: true }).click()
      await screens.toasts().filter({ hasText: "Déclaration effacée" }).first().waitFor()
      report.check(recordCount() === 0 && attachedTo() === "", "la fiche est effacée en base, l'achat n'y est plus rattaché")
      await openPurchases()
      const row = await rowText(purchaseRow())
      report.check(row.includes("À récupérer"), "l'achat redevient « À récupérer »", row)
    }],
    ["suppression", async (report) => {
      const text = await deletePurchase()
      report.check(text.includes("Sa facture est supprimée avec lui"), "la confirmation annonce la suppression de la facture", text.slice(0, 160))
      const gone = await assetStatus("/admin/api/assets")
      report.check(purchaseCount() === 0 && gone === 404, "l'achat est supprimé, sa facture part avec lui", `${gone}`)
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    // Lue avant tout retrait : un passage interrompu pendant la saisie ne l'a pas encore relevée
    if (purchaseCount() > 0) state.fileKey = one(`select "fileKey" ${ofRun}`)
    // L'achat part par l'app, qui supprime aussi l'objet R2 de sa facture
    if (purchaseCount() > 0) await stage("suppression de l'achat", deletePurchase)
    if (purchaseCount() > 0) report.check(false, "aucun objet R2 ne reste sans son achat", `à retirer du bucket de dev : ${state.fileKey}`)
    await stage("lignes du passage", () => {
      // La fiche du passage n'a pas de justificatif : rien à retirer du bucket, sa suppression relâche les achats
      if (recordCount() > 0) sql(`delete ${ofPeriod()}`)
      sql(`delete ${ofRun}`)
      report.check(purchaseCount() + recordCount() === 0, "aucune ligne du passage ne reste en base")
    })
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
