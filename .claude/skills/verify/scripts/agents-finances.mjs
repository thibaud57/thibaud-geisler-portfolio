// Parcours d'un agent qui tient les finances par le serveur MCP, sur l'app lancée et le bucket R2 admin de dev : une clé sans le
// domaine est refusée, une dépense se crée, se lit, reçoit un achat pro et se supprime, un prêt suspendu se relit en trois phases à
// l'écran Dettes, un placement reçoit ses relevés puis le rapport par la commande `curl` rendue, un agent ne retire pas ce relevé
// et le propriétaire supprime le placement, son rapport compris, par l'écran.
// Tout est fictif, sous le préfixe du passage : les montants de l'admin ne changent que le temps du passage.

import { randomUUID } from "node:crypto"

import {
  BASE, apiKeyScreens, blankPdf, callTool, checkedSignOut, cleanupStage, connectMcp, consoleStep, deleteArgs, depositTool, flat,
  frDate, initializeStatus, isoDay, one, openAdmin, play, purgeCrmLeftovers, refusalDetail, refusalOf, runPrefix, shortMonth, sql,
  storedKey, unusedAccountingMonth,
} from "./_common.mjs"

const prefix = runPrefix()
const ids = { bank: `${prefix}-banque`, broker: `${prefix}-bourse` }
const agentNames = { finances: `${prefix} finances`, outsider: `${prefix} crm` }
const names = {
  bank: `Globex Banque ${prefix}`, broker: `Globex Bourse ${prefix}`,
  expense: `${prefix} Assurance habitation`, proExpense: `${prefix} Suite logicielle`, purchase: `${prefix} licence`,
  loan: `${prefix} Prêt travaux`, placement: `${prefix} PEA Acme`,
}

// Jour de Paris, celui que l'app lit : toutes les dates se comptent depuis lui
const [day, month, year] = frDate(new Date()).split("/").map(Number)
const today = new Date(year, month - 1, day)
const inMonths = (offset, onDay) => new Date(year, month - 1 + offset, onDay)
const startedOn = inMonths(-30, 5)
const balanceOn = inMonths(-1, 5)
// Six échéances suspendues dans quatre mois : la projection en recule sa fin, rien ne change aujourd'hui
const suspension = { from: inMonths(4, 5), to: inMonths(10, 4), lastBefore: inMonths(4, 4), resumes: inMonths(10, 5) }
const firstOn = new Date(year - 1, 11, 31)
const statementCents = { first: 1_200_000, second: 1_940_000, paidIn: 600_000 }
const gainCents = statementCents.second - statementCents.first - statementCents.paidIn

const french = (value, options) => flat(new Intl.NumberFormat("fr-FR", options).format(value))
const gainAmount = french(gainCents / 100, { style: "currency", currency: "EUR", maximumFractionDigits: 0, signDisplay: "exceptZero" })
const gainRate = french(gainCents / (statementCents.first + statementCents.paidIn), {
  style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero",
})

const pdf = await blankPdf()

const session = await openAdmin({ timeout: 60_000 })
const { page, context, errors, screens } = session
const { createKey, deleteKey } = apiKeyScreens(page)
const state = {
  finances: null, comptabilite: null, agents: [], reportFile: "",
  expenseId: "", proExpenseId: "", loanId: "", placementId: "", statementId: "",
}

const call = (name, args) => callTool(state.finances, name, args)
const accounting = (name, args) => callTool(state.comptabilite, name, args)
const { deposit, removeDir } = depositTool(call, "finances_upload", "finances-verify-depot-")

const create = async (entity, data) => (await call("finances_create", { entity, data })).id
const read = (entity, id) => call("finances_fetch", { entity, id })
const remove = (entity, id, label) => call("finances_delete", deleteArgs(entity, id, label))

const ofExpenses = `from finances."Expense" where name like '${prefix}%'`
const ofPurchases = `from freelance."Purchase" where label like '${prefix}%'`
const ofLoans = `from finances."Loan" where name like '${prefix}%'`
const ofPlacements = `from finances."Placement" where name like '${prefix}%'`
const ofStatements = `from finances."PlacementStatement" where "placementId" in (select id ${ofPlacements})`
const ofCompanies = `from freelance."Company" where slug like '${prefix}%'`
const ofAccesses = `from auth.apikey where name like '${prefix} %'`
const count = (of) => Number(one(`select count(*) ${of}`))
const storedReport = () => one(`select "fileKey" ${ofStatements} and "fileKey" is not null`)
const guardedUrl = () => `${BASE}/admin/api/assets/${state.reportFile}`
const guardedStatus = async () => (await context.request.get(guardedUrl())).status()

// La vue détail ouverte d'une fiche, hydratée
async function detail(name) {
  const opened = page.getByRole("dialog", { name, exact: true })
  await opened.waitFor()
  await page.waitForTimeout(600)
  return opened
}

// La valeur de la clé reste en mémoire du script, jamais affichée
async function newAccess(name, domains) {
  const value = await createKey(name, domains)
  state.agents.push(name)
  return value
}

await play(
  "agents-finances",
  [
    ["préparation", async () => {
      sql(`
        insert into freelance."Company" (id, slug, name, types, sectors, "updatedAt")
          values ('${ids.bank}', '${ids.bank}', '${names.bank}', '{ETABLISSEMENT_FINANCIER}', '{}', now()),
                 ('${ids.broker}', '${ids.broker}', '${names.broker}', '{ETABLISSEMENT_FINANCIER}', '{}', now());
      `)
    }],
    ["accès par clé", async (report) => {
      const outsider = await newAccess(agentNames.outsider)
      // La même clé porte la comptabilité : l'achat pro s'y rattache à sa ligne de budget
      const agent = await newAccess(agentNames.finances, ["Comptabilité", "Finances"])
      const statuses = [
        await initializeStatus("finances"), await initializeStatus("finances", outsider), await initializeStatus("finances", agent),
      ]
      report.check(statuses.join(" ") === "401 403 200", "sans clé 401, clé du seul CRM 403, clé du domaine 200", statuses.join(" "))
      state.finances = await connectMcp("finances", agent)
      state.comptabilite = await connectMcp("comptabilite", agent)
      const { tools } = await state.finances.listTools()
      const listed = tools.map((tool) => tool.name.replace("finances_", "")).sort().join(",")
      const deletable = tools.find((tool) => tool.name === "finances_delete")?.inputSchema?.properties?.entity?.enum ?? []
      report.check(
        listed === "create,delete,fetch,query,search,update,upload" && deletable.includes("loan") && !deletable.includes("loan-document"),
        "le domaine sert sept outils, un document de prêt ne se supprime pas",
        `${listed} | ${deletable.join(",")}`,
      )
    }],
    ["dépense", async (report) => {
      const data = { name: names.expense, usage: "PERSO", category: "ASSURANCE", frequency: "ANNUEL", amount: 240 }
      state.expenseId = await create("expense", data)
      const { results } = await call("finances_search", { query: names.expense })
      const expense = await read("expense", state.expenseId)
      report.check(
        results.length === 1 && results[0].id === state.expenseId && expense.amount === 240 && expense.monthlyCost === 20
          && one(`select "amountCents" ${ofExpenses}`) === "24000",
        "la dépense créée en euros se retrouve par son nom et se lit avec son coût par mois",
        `${results.length} résultat(s), ${expense.amount} €, ${expense.monthlyCost} €/mois`,
      )
      const shown = flat(await screens.detailText(`/admin/budget?detail=${state.expenseId}`))
      report.check(shown.includes(names.expense) && shown.includes("240,00 €"), "l'écran Budget montre la dépense écrite par l'agent", shown.slice(0, 160))
    }],
    ["achat rattaché au budget", async (report) => {
      state.proExpenseId = await create("expense", { name: names.proExpense, usage: "PRO", category: "LOGICIEL", frequency: "ANNUEL", amount: 120 })
      // Impayé et daté d'avant toute fiche comptable : aucune période de TVA ni aucun montant réel ne le compte
      const { id } = await accounting("comptabilite_create", {
        entity: "purchase",
        data: {
          label: names.purchase, supplier: `${prefix} Acme`, category: "LOGICIEL", vatKind: "SANS_TVA", ht: 120,
          issuedOn: isoDay(unusedAccountingMonth().monthStart),
        },
      })
      const attach = (expenseId) => accounting("comptabilite_update", { entity: "purchase", id, fields: { expenseId } })
      await attach(state.proExpenseId)
      const refused = await refusalOf(attach(state.expenseId))
      const fetched = await accounting("comptabilite_fetch", { entity: "purchase", id })
      report.check(
        refused?.includes("expense_not_professional") && fetched.expenseId === state.proExpenseId && !JSON.stringify(fetched).includes(names.proExpense),
        "🔍 l'achat se rattache à la dépense Pro, pas à la Perso ; sa lecture rend l'identifiant sans le nom",
        refusalDetail(refused, 120),
      )
      await accounting("comptabilite_delete", deleteArgs("purchase", id, names.purchase))
    }],
    ["suppression d'une dépense", async (report) => {
      const wrong = await refusalOf(remove("expense", state.expenseId, `${names.expense} bis`))
      report.check(wrong?.includes(names.expense) && count(ofExpenses) === 2, "🔍 un autre nom que celui de la dépense est refusé", refusalDetail(wrong, 120))
      await remove("expense", state.expenseId, names.expense)
      await remove("expense", state.proExpenseId, names.proExpense)
      report.check(count(ofExpenses) === 0, "chaque dépense se supprime par son nom exact")
    }],
    ["prêt et suspension", async (report) => {
      state.loanId = await create("loan", {
        name: names.loan, kind: "IMMOBILIER", direction: "EMPRUNTE", companyId: ids.bank, capital: 200000,
        startedOn: isoDay(startedOn), chargeDay: 5, balance: 187500, balanceOn: isoDay(balanceOn), payment: 980, rate: 3.45,
      })
      const before = await read("loan", state.loanId)
      await create("loan-phase", { loanId: state.loanId, nature: "SUSPENSION", startsOn: isoDay(suspension.from), endsOn: isoDay(suspension.to) })
      const loan = await read("loan", state.loanId)
      const phases = loan.phases
        .toSorted((left, right) => left.startsOn.localeCompare(right.startsOn))
        .map(({ nature, startsOn, endsOn, rate, payment }) => `${nature} ${startsOn} ${endsOn} ${rate} ${payment}`)
      const expected = [
        `AMORTISSEMENT ${isoDay(startedOn)} ${isoDay(suspension.lastBefore)} 3.45 980`,
        `SUSPENSION ${isoDay(suspension.from)} ${isoDay(suspension.to)} 0 0`,
        `AMORTISSEMENT ${isoDay(suspension.resumes)} null 3.45 980`,
      ]
      report.check(phases.join() === expected.join(), "la suspension scinde l'amortissement, repris aux mêmes conditions", phases.join(" ; "))
      report.check(
        loan.projectedEndOn > before.projectedEndOn,
        "la fin calculée recule avec la suspension",
        `${before.projectedEndOn} puis ${loan.projectedEndOn}`,
      )

      await screens.goto(`/admin/dettes?detail=${state.loanId}`)
      const opened = await detail(names.loan)
      const lines = (await opened.locator("li").filter({ hasText: /Amortissement|Suspension/ }).allTextContents()).map(flat)
      const periods = [
        ["Amortissement", `${shortMonth(startedOn)} à ${shortMonth(suspension.lastBefore)}`],
        ["Suspension", `${shortMonth(suspension.from)} à ${shortMonth(suspension.to)}`],
        ["Amortissement", `depuis ${shortMonth(suspension.resumes)}`],
      ]
      const text = flat(await opened.innerText())
      const [endYear, endMonth] = loan.projectedEndOn.split("-").map(Number)
      report.check(
        lines.length === 3 && text.includes("3 phases")
          && periods.every(([nature, period]) => lines.some((line) => line.includes(nature) && line.includes(period)))
          && text.includes(shortMonth(new Date(endYear, endMonth - 1, 1))),
        "l'écran Dettes relit les trois phases et la fin reculée",
        lines.join(" ; "),
      )
    }],
    ["placement et premier relevé", async (report) => {
      state.placementId = await create("placement", {
        name: names.placement, companyId: ids.broker, category: "ACTIONS", vehicle: "PEA", monthlyPayment: 500, paymentDay: 5, targetShare: 10,
      })
      const first = { placementId: state.placementId, on: isoDay(firstOn), value: statementCents.first / 100 }
      const paid = await refusalOf(create("placement-statement", { ...first, paidIn: 100 }))
      report.check(paid?.includes("paid_in_on_first") && count(ofStatements) === 0, "🔍 un versé sur le premier relevé est refusé", refusalDetail(paid, 120))
      await create("placement-statement", first)
      report.check(count(ofStatements) === 1, "le premier relevé s'écrit sans versé")
    }],
    ["second relevé", async (report) => {
      state.statementId = await create("placement-statement", {
        placementId: state.placementId, on: isoDay(today), value: statementCents.second / 100, paidIn: statementCents.paidIn / 100,
      })
      const written = await read("placement-statement", state.statementId)
      report.check(
        written.paidIn === statementCents.paidIn / 100 && written.gain === gainCents / 100 && written.hasReport === false,
        "le second relevé garde son versé et rend le gain de la période",
        `versé ${written.paidIn}, gain ${written.gain}`,
      )
      const update = (paidIn) => call("finances_update", { entity: "placement-statement", id: state.statementId, fields: { paidIn } })
      await update(null)
      const unknown = await read("placement-statement", state.statementId)
      await update(statementCents.paidIn / 100)
      report.check(unknown.paidIn === null && unknown.gain === null, "🔍 sans versé, le gain reste inconnu et non zéro", `gain ${unknown.gain}`)

      await screens.openTable("/admin/investissement", prefix)
      // L'établissement écarte la ligne de la carte de répartition, qui nomme aussi le placement
      const row = flat((await screens.rows().filter({ hasText: names.placement }).filter({ hasText: names.broker }).textContent()) ?? "")
      report.check(row.includes(gainAmount) && row.includes(gainRate), "l'écran Investissement relit le gain", `attendu ${gainRate} et ${gainAmount} | ${row}`)
    }],
    ["rapport", async (report) => {
      const target = { entity: "placement-statement", id: state.statementId, slot: "report", contentType: "application/pdf" }
      const named = await refusalOf(call("finances_upload", { ...target, name: "Rapport", size: pdf.length }))
      report.check(named?.includes("takes no name"), "🔍 un nom sur un rapport est refusé", refusalDetail(named, 120))
      const done = await deposit(target, pdf)
      state.reportFile = storedKey(done)
      report.check(
        state.reportFile.startsWith("freelance/finances/placements/") && storedReport() === state.reportFile,
        "le PUT de curl rattache le rapport au relevé",
        state.reportFile || `dépôt échoué, curl code ${done.first.exit} : ${done.first.body.slice(0, 120)}`,
      )
      const replay = done.replay()
      report.check(replay.exit !== 0 && storedReport() === state.reportFile, "🔍 la même adresse rejouée est refusée", `curl code ${replay.exit}`)

      const guarded = await context.request.get(guardedUrl())
      const anonymous = await fetch(guardedUrl(), { redirect: "manual" })
      await anonymous.body?.cancel()
      const published = (await context.request.get(`${BASE}/api/assets/${state.reportFile}`)).status()
      report.check(
        guarded.status() === 200 && guarded.headers()["content-type"] === "application/pdf" && anonymous.status !== 200 && published === 404,
        "le rapport se lit par la route de l'admin avec session, pas sans elle ni par la route publique",
        `session ${guarded.status()} ${guarded.headers()["content-type"]}, sans session ${anonymous.status}, publique ${published}`,
      )
    }],
    ["relevé à rapport retenu", async (report) => {
      const { label } = await read("placement-statement", state.statementId)
      const refusals = [
        await refusalOf(remove("placement-statement", state.statementId, label)),
        await refusalOf(remove("placement", state.placementId, names.placement)),
      ]
      report.check(
        refusals.every((refusal) => refusal?.includes("an agent removes no file")) && count(ofStatements) === 2
          && (await guardedStatus()) === 200,
        "un agent ne supprime ni le relevé qui porte un rapport ni son placement",
        refusals.map((refusal) => refusalDetail(refusal, 100)).join(" | "),
      )
    }],
    ["lien d'un relevé", async (report) => {
      await screens.goto(`/admin/finances/fiche/placement-statement/${state.statementId}`)
      await page.waitForURL((url) => url.pathname === "/admin/investissement" && url.searchParams.get("detail") === state.placementId)
      const opened = await detail(names.placement)
      report.check(flat(await opened.innerText()).includes("2 relevés"), "le lien d'un relevé mène à la vue détail de son placement")

      const unknown = `/admin/finances/fiche/placement-statement/${randomUUID()}`
      await screens.goto(unknown)
      await page.waitForTimeout(1500)
      const body = flat(await page.locator("body").innerText())
      report.check(
        /could not be found|introuvable/i.test(body) && page.url() === `${BASE}${unknown}`,
        "🔍 un identifiant inconnu rend une page introuvable",
        body.slice(0, 100),
      )
    }],
    ["suppression par le propriétaire", async (report) => {
      await screens.deleteRow("/admin/investissement", names.placement)
      const status = await guardedStatus()
      report.check(count(ofPlacements) === 0 && status === 404, "le placement supprimé à l'écran emporte ses relevés et son rapport", `fichier ${status}`)

      const { phases, balances } = await read("loan", state.loanId)
      const deleted = await remove("loan", state.loanId, names.loan)
      const cascade = deleted.cascade.map(({ entity, ids: gone }) => `${entity} ${gone.length}`).join(", ")
      report.check(
        count(ofLoans) === 0 && cascade === `loan-phase ${phases.length}, loan-balance ${balances.length}`,
        "le prêt sans document se supprime par son nom, ses phases et son restant dû avec lui",
        cascade,
      )
    }],
    consoleStep(errors),
  ],
  async (report) => {
    const stage = cleanupStage(report)
    // Par l'écran : lui seul retire aussi le rapport du bucket
    await stage("placement du passage", async () => {
      if (count(ofPlacements) === 0) return
      // Une étape interrompue après le dépôt n'a pas relevé la clé
      state.reportFile ||= storedReport()
      await screens.deleteRow("/admin/investissement", names.placement)
    })
    await stage("fichier du passage", async () => {
      if (state.reportFile === "") return
      const status = await guardedStatus()
      const toRemove = status === 404 ? "" : `${status}, à retirer par l'écran Assets : ${state.reportFile}`
      report.check(status === 404, "le fichier déposé ne répond plus", toRemove)
    })
    await stage("fermeture des clients MCP", async () => {
      await state.finances?.close()
      await state.comptabilite?.close()
    })
    for (const name of state.agents) await stage("suppression d'une clé par l'écran", () => deleteKey(name))
    await stage("lignes du passage", () => {
      const orphans = sql(`select "fileKey" ${ofStatements} and "fileKey" is not null`)
      report.check(orphans === "", "aucun fichier à retirer par l'écran Assets", orphans.replaceAll("\n", ", "))
      // L'achat, le prêt et le placement d'abord : ils retiennent la dépense et les établissements
      sql(`delete ${ofPurchases}; delete ${ofExpenses}; delete ${ofLoans}; delete ${ofPlacements}; delete ${ofAccesses}`)
      purgeCrmLeftovers(prefix)
      const left = [ofPurchases, ofExpenses, ofLoans, ofPlacements, ofCompanies, ofAccesses].map(count)
      report.check(left.every((rows) => rows === 0), "aucune ligne ni clé du passage ne reste en base", left.join(" "))
    })
    await stage("suppression du dossier temporaire", removeDir)
    await stage("déconnexion de la session admin", () => checkedSignOut(report, session))
  },
)
