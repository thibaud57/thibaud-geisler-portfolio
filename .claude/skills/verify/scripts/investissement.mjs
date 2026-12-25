// Parcours des placements : un établissement créé sur sa fiche porte un placement à 300 € le 15, un premier relevé sans
// versé, un second au versé proposé puis corrigé, qui donne son gain ; un PDF glissé sur ce relevé s'ouvre depuis la vue
// Par année, Budget porte le versement, l'établissement lié se refuse à la suppression, puis le placement (et son fichier
// du bucket R2 de dev) et l'établissement se suppriment.

import {
  BASE, blankPdf, cleanupStage, closeAdmin, factTexts, flat, frDate, isoDay, one, openAdmin, play, runPrefix, sampleErrors, sql,
} from "./_common.mjs"

const prefix = runPrefix()
const institution = { name: `Globex Bourse ${prefix}`, slug: `${prefix}-bourse`, type: "Établissement financier" }
const placement = `${prefix} ETF`
const reportName = "Rapport fictif.pdf"
const ofPlacement = `from finances."Placement" where name like '${prefix}%'`
const ofStatements = `from finances."PlacementStatement" where "placementId" in (select id ${ofPlacement})`
const ofCompany = `from freelance."Company" where slug like '${prefix}%'`

// Jour de Paris, celui que l'app lit : toutes les dates des relevés se comptent depuis lui
const [day, month, year] = frDate(new Date()).split("/").map(Number)
const today = new Date(year, month - 1, day)
// Cent jours en arrière au moins et toujours dans une année passée : le gain de l'année a ainsi un point de départ
const firstOn = new Date(Math.min(new Date(year, month - 1, day - 100), new Date(year - 1, 11, 31)))
const monthlyCents = 30_000
const paymentDay = 15
const monthsSince = (year - firstOn.getFullYear()) * 12 + today.getMonth() - firstOn.getMonth()
// Les 15 tombés après le premier relevé et jusqu'au second, aujourd'hui compris
const payments = Array.from({ length: monthsSince + 1 }, (_, index) => new Date(firstOn.getFullYear(), firstOn.getMonth() + index, paymentDay))
  .filter((date) => date > firstOn && date <= today).length
const proposedCents = payments * monthlyCents
const nextPayment = new Date(year, day <= paymentDay ? month - 1 : month, paymentDay)

// Versé corrigé après un dépôt en plus, puis une valeur qui laisse 700 € de gain
const firstCents = 1_420_000
const paidCents = proposedCents + 15_000
const gainCents = 70_000
const secondCents = firstCents + paidCents + gainCents

const french = (value, options) => flat(new Intl.NumberFormat("fr-FR", options).format(value))
const euros = (cents, options) => french(cents / 100, { style: "currency", currency: "EUR", ...options })
const wholeEuros = (cents) => euros(cents, { maximumFractionDigits: 0 })
const gainAmount = euros(gainCents, { maximumFractionDigits: 0, signDisplay: "exceptZero" })
const gainRate = french(gainCents / (firstCents + paidCents), {
  style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero",
})

const session = await openAdmin({ timeout: 60_000 })
const { page, context, errors, screens } = session
const state = { fileKey: "", budget: { monthlyCents: 0, vital: "" } }

const count = (of) => Number(one(`select count(*) ${of}`))
// L'établissement écarte la ligne de la carte de répartition, qui nomme aussi le placement
const placementRow = () => screens.rows().filter({ hasText: placement }).filter({ hasText: institution.name })
const rowText = async (row) => flat((await row.textContent()) ?? "")
const form = (title) => page.getByRole("dialog", { name: title, exact: true })
const detail = () => form(placement)
const toast = (text) => screens.toasts().filter({ hasText: text }).first().waitFor()
const paidField = (scope) => scope.getByRole("spinbutton", { name: "Versé depuis le dernier relevé", exact: true })
const valueField = (scope) => scope.getByRole("spinbutton", { name: "Valeur", exact: true })
const statusOf = async (path) => (await context.request.get(`${BASE}${path}`)).status()
const guardedPath = () => `/admin/api/assets/${state.fileKey}`
const storedKey = () => one(`select "fileKey" ${ofStatements} and "fileKey" is not null`)

async function openDetail() {
  await screens.openTable("/admin/investissement", prefix)
  await placementRow().click()
  await detail().waitFor()
  await page.waitForTimeout(600)
}

// « Par mois » en centimes et le texte de la carte « Minimum vital ». Sans recherche : les indicateurs suivent les lignes filtrées
async function budgetFacts() {
  await screens.openTable("/admin/budget")
  const total = await screens.monthlyCents()
  const vital = (await factTexts(page)).find((text) => text.startsWith("Minimum vital"))
  return { monthlyCents: total, vital }
}

// Glisser-déposer d'un fichier sur la zone de dépôt, comme depuis le bureau
async function dropPdf(scope, name) {
  const bytes = [...(await blankPdf())]
  const dataTransfer = await page.evaluateHandle(({ content, fileName }) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([Uint8Array.from(content)], fileName, { type: "application/pdf" }))
    return transfer
  }, { content: bytes, fileName: name })
  const zone = scope.locator("label").filter({ hasText: "Glisser un fichier ici" })
  await zone.dispatchEvent("drop", { dataTransfer })
  await scope.getByText(name).waitFor()
}

await play(
  "investissement",
  [
    ["établissement", async (report) => {
      await screens.createCompany(institution)
      report.check(
        count(`${ofCompany} and 'ETABLISSEMENT_FINANCIER' = any(types)`) === 1,
        "l'entreprise est créée avec le type « Établissement financier »",
      )
      state.budget = await budgetFacts()
    }],
    ["placement", async (report) => {
      await screens.openTable("/admin/investissement", prefix)
      await page.getByRole("button", { name: "Nouveau placement" }).first().click()
      const added = form("Nouveau placement")
      await added.getByRole("textbox", { name: "Nom", exact: true }).fill(placement)
      await screens.choose(added, "Établissement", institution.name, institution.name)
      await added.getByRole("textbox", { name: "Support", exact: true }).fill("PEA")
      await added.getByRole("spinbutton", { name: "Cible (%)", exact: true }).fill("65")
      await added.getByRole("spinbutton", { name: "Versement mensuel", exact: true }).fill(String(monthlyCents / 100))
      await added.getByRole("spinbutton", { name: "Jour du versement", exact: true }).fill(String(paymentDay))
      await screens.save(added)
      await toast("Placement créé")
      await screens.search(prefix)
      await placementRow().waitFor()
      report.check(count(ofPlacement) === 1, "le placement est créé et rejoint la table")
    }],
    ["premier relevé", async (report) => {
      await openDetail()
      await detail().getByRole("button", { name: "Nouveau relevé" }).click()
      const added = form("Nouveau relevé")
      await added.waitFor()
      report.check((await paidField(added).count()) === 0, "le premier relevé ne demande pas de versé")
      await valueField(added).fill(String(firstCents / 100))
      await screens.pickDay(added.locator('button[id$="-on"]'), firstOn)
      await screens.save(added)
      await toast("Relevé créé")
      const stored = sql(`select "on", "valueCents", "paidInCents" ${ofStatements}`)
      report.check(stored === `${isoDay(firstOn)}|${firstCents}|`, "le premier relevé s'écrit sans versé", stored)
    }],
    ["second relevé", async (report) => {
      await screens.openTable("/admin/investissement", prefix)
      await page.getByRole("button", { name: "Nouveau relevé" }).first().click()
      const added = form("Nouveau relevé")
      await screens.choose(added, "Placement", placement)
      const proposed = await paidField(added).inputValue()
      const help = `Proposé : ${payments} versement${payments > 1 ? "s" : ""} de ${wholeEuros(monthlyCents)}`
      report.check(
        proposed === String(proposedCents / 100) && flat(await added.innerText()).includes(help),
        "le versé proposé compte les jours de versement depuis le relevé précédent",
        `attendu ${proposedCents / 100} (« ${help} »), lu ${proposed}`,
      )
      await paidField(added).fill(String(paidCents / 100))
      await valueField(added).fill(String(secondCents / 100))
      await screens.save(added)
      await toast("Relevé créé")
      const stored = sql(`select "on", "valueCents", "paidInCents" ${ofStatements} order by "on" desc limit 1`)
      report.check(stored === `${isoDay(today)}|${secondCents}|${paidCents}`, "le relevé du jour garde le versé corrigé", stored)
    }],
    ["gain", async (report) => {
      await screens.openTable("/admin/investissement", prefix)
      const row = await rowText(placementRow())
      report.check(
        [wholeEuros(secondCents), wholeEuros(paidCents), gainRate, gainAmount].every((part) => row.includes(part)),
        "la ligne montre la valeur, le versé de l'année et le gain en pourcentage et en euros",
        `attendu ${gainRate} et ${gainAmount} | ${row}`,
      )
    }],
    ["rapport", async (report) => {
      await openDetail()
      await detail().getByRole("button", { name: `Modifier le relevé du ${frDate(today)}` }).click()
      const edited = form("Modifier le relevé")
      await edited.waitFor()
      await dropPdf(edited, reportName)
      await screens.save(edited)
      await toast("Relevé mis à jour")
      state.fileKey = storedKey()
      report.check(state.fileKey !== "", "le PDF glissé est rangé sur le relevé")

      await screens.openTable("/admin/investissement/annees", prefix)
      const link = page.getByRole("link", { name: `Rapport du relevé de ${placement} au ${frDate(today)}` })
      const href = await link.getAttribute("href")
      const opened = await context.request.get(`${BASE}${href}`)
      report.check(
        href === guardedPath() && opened.status() === 200 && opened.headers()["content-type"] === "application/pdf",
        "le rapport s'ouvre depuis la vue Par année sous la session",
        `${href} ${opened.status()} ${opened.headers()["content-type"]}`,
      )
      const published = await statusOf(`/api/assets/${state.fileKey}`)
      report.check(published === 404, "la route publique ne le sert pas", `${published}`)
    }],
    ["budget", async (report) => {
      const after = await budgetFacts()
      await screens.search(prefix)
      const cells = (await placementRow().locator("td").allTextContents()).map(flat)
      const due = frDate(nextPayment)
      report.check(
        (await screens.rows().filter({ hasText: "Versements" }).count()) > 0
          && cells.some((cell) => cell.includes(euros(monthlyCents)))
          && cells.some((cell) => cell.includes(due)),
        "Budget porte le versement sous « Versements » avec son prochain prélèvement",
        `attendu ${due} | ${cells.join(" ; ")}`,
      )
      const raise = after.monthlyCents - state.budget.monthlyCents
      report.check(raise === monthlyCents, "« Par mois » monte du versement", `${raise} centimes`)
      report.check(after.vital === state.budget.vital, "le minimum vital ne bouge pas", `${state.budget.vital} puis ${after.vital}`)
    }],
    ["établissement retenu", async (report) => {
      await screens.openList("/admin/entreprises")
      await screens.search(prefix)
      await screens.rows().filter({ hasText: institution.name }).getByRole("button", { name: /^Supprimer/ }).click()
      const confirmation = page.getByRole("alertdialog")
      await confirmation.getByRole("button", { name: "Supprimer", exact: true }).click()
      await confirmation.getByText("Placements :").waitFor()
      const refusal = flat(await confirmation.innerText())
      report.check(
        refusal.includes(`Placements : ${placement}.`) && count(ofCompany) === 1,
        "la suppression de l'établissement est refusée et nomme le placement",
        refusal.slice(0, 200),
      )
      await confirmation.getByRole("button", { name: "Annuler" }).click()
    }],
    ["suppression", async (report) => {
      await screens.deleteRow("/admin/investissement", placement)
      const status = await statusOf(guardedPath())
      report.check(
        count(ofPlacement) === 0 && status === 404,
        "le placement supprimé sort de la base, son rapport ne répond plus",
        `fichier ${status}`,
      )
      await screens.deleteRow("/admin/entreprises", institution.name)
      report.check(count(ofCompany) === 0, "son établissement se supprime alors")
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    // Par l'écran d'abord : lui seul retire aussi le fichier du bucket
    await stage("placement du passage", async () => {
      if (count(ofPlacement) === 0) return
      // Une étape interrompue après le dépôt n'a pas relevé la clé
      state.fileKey ||= storedKey()
      await screens.deleteRow("/admin/investissement", placement)
    })
    await stage("fichier du passage", async () => {
      if (state.fileKey === "") return
      const status = await statusOf(guardedPath())
      const toRemove = status === 404 ? "" : `${status}, à retirer par l'écran Assets : ${state.fileKey}`
      report.check(status === 404, "le fichier déposé ne répond plus", toRemove)
    })
    await stage("lignes du passage", () => {
      const orphans = sql(`select "fileKey" ${ofStatements} and "fileKey" is not null`)
      report.check(orphans === "", "aucun fichier à retirer par l'écran Assets", orphans.replaceAll("\n", ", "))
      // Le placement d'abord : il restreint la suppression de son établissement, ses relevés le suivent
      sql(`delete ${ofPlacement}; delete ${ofCompany}`)
      report.check(count(ofPlacement) + count(ofCompany) === 0, "aucune ligne du passage ne reste en base")
    })
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
