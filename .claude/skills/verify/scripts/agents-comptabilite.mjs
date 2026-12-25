// Parcours d'un agent qui tient la comptabilité par le serveur MCP, sur l'app lancée et le bucket R2 admin de dev : une clé sans le
// domaine est refusée, une facture se crée depuis un CRA et reçoit son PDF par la commande `curl` rendue, son paiement fait naître un
// mois URSSAF qui se déclare avec son justificatif, une « Prélevée » ne s'efface pas par un agent, puis la facture se supprime avec son PDF.
// Le mois joué précède toute facture payée, toute déclaration et tout taux de la base : aucune fiche réelle n'est touchée, aucun
// montant réel ne change.

import { randomUUID } from "node:crypto"

import {
  apiKeyScreens, BASE, blankPdf, callTool, cleanupStage, closeAdmin, connectMcp, deleteArgs, depositTool, flat, initializeStatus, isoDay,
  nextInvoiceNumber, one, openAdmin, play, purgeCrmLeftovers, refusalDetail, refusalOf, runPrefix, sampleErrors, sql, storedKey,
  unusedAccountingMonth,
} from "./_common.mjs"

const prefix = runPrefix()
const ids = {
  client: `${prefix}-acme`, esn: `${prefix}-globex`, opportunity: `${prefix}-mission`, phase: randomUUID(), report: randomUUID(), rate: randomUUID(),
}
const names = { key: `${prefix} comptabilite`, outsiderKey: `${prefix} crm` }

const today = new Date()
const { monthStart, monthEnd } = unusedAccountingMonth()
const month = isoDay(monthStart).slice(0, 7)
const periodKey = `urssaf:${month}`
const number = nextInvoiceNumber(monthStart)

const pdf = await blankPdf()

const session = await openAdmin({ timeout: 60_000 })
const { page, context, errors, screens } = session
const { createKey, deleteKey } = apiKeyScreens(page)
const state = { client: null, keys: [], invoiceId: "", invoiceKey: "", receiptKey: "" }

const call = (name, args) => callTool(state.client, name, args)
const { deposit, removeDir } = depositTool(call, "comptabilite_upload", "comptabilite-verify-depot-")
const depositDetail = ({ first }, key) => key || `dépôt échoué, curl code ${first.exit} : ${first.body.slice(0, 120)}`

const invoiceColumn = (expression) => one(`select ${expression} from freelance."Invoice" where "opportunityId" = '${ids.opportunity}'`)
const ofPeriod = `from freelance."UrssafDeclaration" where month = '${isoDay(monthStart)}'`
const declared = () => one(`select count(*) ${ofPeriod}`) === "1"
const assetStatus = async (route, key) => (await context.request.get(`${BASE}${route}/${key}`)).status()

async function newKey(name, domain) {
  const key = await createKey(name, domain)
  state.keys.push(name)
  return key
}

const updatePeriod = (fields) => call("comptabilite_update", { entity: "urssaf-declaration", id: periodKey, fields })
const fetchPeriod = () => call("comptabilite_fetch", { entity: "urssaf-declaration", id: periodKey })

// Seul l'admin rouvre une « Prélevée » : le passage rend la fiche effaçable par SQL
function deletePeriod(label) {
  sql(`update freelance."UrssafDeclaration" set "debitedOn" = null where month = '${isoDay(monthStart)}'`)
  return call("comptabilite_delete", deleteArgs("urssaf-declaration", periodKey, label))
}

await play(
  "agents-comptabilite",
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
        insert into freelance."ActivityReport" (id, month, "workedDays", "sentAt", "opportunityId", "phaseId", "updatedAt")
          values ('${ids.report}', '${isoDay(monthStart)}', 19.5, '${isoDay(monthEnd)}', '${ids.opportunity}', '${ids.phase}', now());
        insert into freelance."AccountingRate" (id, "validFrom", "contributionRateBp", "withAcre", "taxProvisionRateBp", "publisherId", "updatedAt")
          select '${ids.rate}', '${isoDay(monthStart)}', 2500, false, 1000, p.id, now()
            from "Publisher" p join freelance."Company" c on c."legalEntityId" = p."legalEntityId" limit 1;
      `)
    }],
    ["accès par clé", async (report) => {
      const outsider = await newKey(names.outsiderKey)
      const key = await newKey(names.key, "Comptabilité")
      const statuses = [
        await initializeStatus("comptabilite"), await initializeStatus("comptabilite", outsider), await initializeStatus("comptabilite", key),
      ]
      report.check(statuses.join(" ") === "401 403 200", "sans clé 401, clé du seul CRM 403, clé du domaine 200", statuses.join(" "))
      state.client = await connectMcp("comptabilite", key)
      const { tools } = await state.client.listTools()
      const deletable = tools.find((tool) => tool.name === "comptabilite_delete")?.inputSchema?.properties?.entity?.enum ?? []
      report.check(
        tools.length === 7 && deletable.join(",") === "invoice,purchase,urssaf-declaration,vat-declaration",
        "le domaine sert sept outils, un taux ne se supprime pas",
        `${tools.length} outils, ${deletable.join(",")}`,
      )
    }],
    ["facture depuis le CRA", async (report) => {
      const data = { activityReportId: ids.report, number, issuedOn: isoDay(monthEnd) }
      const incomplete = await refusalOf(call("comptabilite_create", { entity: "invoice", data }))
      const basisPoints = await refusalOf(call("comptabilite_create", { entity: "invoice", data: { ...data, vatRate: 2000 } }))
      report.check(
        incomplete?.includes("vatRate") && basisPoints?.includes("percentage") && invoiceColumn("count(*)") === "0",
        "🔍 une création sans taux de TVA, ou en points de base, est refusée et n'écrit rien",
        refusalDetail(basisPoints, 140),
      )
      state.invoiceId = (await call("comptabilite_create", { entity: "invoice", data: { ...data, vatRate: 20 } })).id
      const row = invoiceColumn(`quantity || ' ' || "dailyRate" || ' ' || "vatRateBp" || ' ' || "contractorId"`)
      const { amounts, contractor } = await call("comptabilite_fetch", { entity: "invoice", id: state.invoiceId })
      report.check(
        row === `19.5 600 2000 ${ids.esn}` && amounts.ht === 11700 && amounts.ttc === 14040 && contractor.name === `Globex ${prefix}`,
        "la facture reprend les jours du CRA, le TJM et le cocontractant de la phase",
        `${row}, ${amounts.ht} HT, ${amounts.ttc} TTC`,
      )
    }],
    ["PDF de la facture", async (report) => {
      const target = { entity: "invoice", id: state.invoiceId, slot: "pdf" }
      const image = await refusalOf(call("comptabilite_upload", { ...target, contentType: "image/png", size: 1000 }))
      report.check(image?.includes("application/pdf"), "🔍 une image est refusée pour une facture", refusalDetail(image, 120))
      const done = await deposit({ ...target, contentType: "application/pdf" }, pdf)
      state.invoiceKey = storedKey(done)
      const [guarded, open] = [await assetStatus("/admin/api/assets", state.invoiceKey), await assetStatus("/api/assets", state.invoiceKey)]
      report.check(
        state.invoiceKey.startsWith("freelance/comptabilite/factures/") && invoiceColumn(`"fileKey"`) === state.invoiceKey && guarded === 200 && open === 404,
        "le PUT de curl rattache le PDF, lu par la seule route de l'admin",
        `${depositDetail(done, state.invoiceKey)}, admin ${guarded}, publique ${open}`,
      )
      report.check(done.replay().exit !== 0, "🔍 la même adresse rejouée est refusée")
    }],
    ["mois URSSAF", async (report) => {
      await call("comptabilite_update", { entity: "invoice", id: state.invoiceId, fields: { paidOn: isoDay(monthEnd) } })
      const period = await fetchPeriod()
      report.check(
        period.status === "A_DECLARER" && period.revenue === 11700 && period.contributions.euros === 2925 && period.record === null,
        "la facture payée fait naître son mois à déclarer, désigné par sa clé",
        `${period.id}, ${period.revenue} €, ${JSON.stringify(period.contributions)}`,
      )
      const receipt = { entity: "urssaf-declaration", id: periodKey, slot: "receipt", contentType: "application/pdf" }
      const early = await refusalOf(call("comptabilite_upload", { ...receipt, size: pdf.length }))
      report.check(early?.includes("comptabilite_update") && !declared(), "🔍 un justificatif avant la fiche est refusé avec sa consigne", refusalDetail(early, 140))

      const written = await updatePeriod({ declaredOn: isoDay(today) })
      const done = await deposit(receipt, pdf)
      state.receiptKey = storedKey(done)
      report.check(
        written.id === periodKey && one(`select "declaredRevenueEuros" || ' ' || "declaredContributionsEuros" ${ofPeriod}`) === "11700 2925" && one(`select "fileKey" ${ofPeriod}`) === state.receiptKey,
        "la date de déclaration crée la fiche, fige ses montants, puis le justificatif s'y rattache",
        depositDetail(done, state.receiptKey),
      )
      await screens.goto(`/admin/declarations/urssaf?detail=${periodKey}`)
      const detail = flat(await screens.dialog().innerText())
      report.check(/Déclarée/i.test(detail) && detail.includes("11 700 €") && detail.includes(number), "l'écran de l'admin montre le mois déclaré par l'agent", detail.slice(0, 160))
    }],
    ["déclaration prélevée", async (report) => {
      await updatePeriod({ debitedOn: isoDay(today) })
      const { label } = await fetchPeriod()
      const refusals = [
        await refusalOf(call("comptabilite_delete", deleteArgs("urssaf-declaration", periodKey, label))), await refusalOf(updatePeriod({ debitedOn: null })),
      ]
      report.check(
        refusals.every((refusal) => refusal?.includes("only the owner")) && one(`select ("debitedOn" is not null)::text ${ofPeriod}`) === "true",
        "un agent n'efface ni une « Prélevée » ni sa date de prélèvement",
        refusals.map((refusal) => refusalDetail(refusal, 90)).join(" | "),
      )
    }],
    ["lien des taux", async (report) => {
      await page.goto(`${BASE}/admin/facturation/taux`, { waitUntil: "load" })
      await page.waitForURL(/\/admin\/entreprises\/[^/]+$/)
      report.check(true, "l'adresse des taux mène à la fiche de la société de l'éditeur")
    }],
    ["suppressions", async (report) => {
      const wrong = await refusalOf(call("comptabilite_delete", deleteArgs("invoice", state.invoiceId, `${number}0`)))
      report.check(wrong?.includes(number) && invoiceColumn("count(*)") === "1", "🔍 un autre numéro que celui de la facture est refusé", refusalDetail(wrong, 120))
      const deleted = await call("comptabilite_delete", deleteArgs("invoice", state.invoiceId, number))
      const gone = await assetStatus("/admin/api/assets", state.invoiceKey)
      report.check(
        invoiceColumn("count(*)") === "0" && deleted.cascade.some((item) => item.ids.includes(state.invoiceKey)) && gone === 404,
        "la facture se supprime par son numéro, son PDF part avec elle",
        `${gone}`,
      )
      const { drift, label } = await fetchPeriod()
      report.check(drift?.currentRevenue === 0, "le mois déclaré signale l'écart qu'elle laisse", JSON.stringify(drift))

      await deletePeriod(label)
      const receiptGone = await assetStatus("/admin/api/assets", state.receiptKey)
      report.check(!declared() && receiptGone === 404, "une « Déclarée » s'efface par le libellé de son mois, son justificatif part", `${receiptGone}`)
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    // Les fiches restées après un échec partent par l'outil, qui retire aussi leur objet R2
    if (state.client && invoiceColumn("count(*)") === "1") {
      await stage("suppression de la facture par l'outil", () =>
        call("comptabilite_delete", deleteArgs("invoice", invoiceColumn("id"), number)))
    }
    if (state.client && declared()) {
      await stage("effacement de la déclaration par l'outil", async () => {
        const { label } = await fetchPeriod()
        await deletePeriod(label)
      })
    }
    if (declared() || invoiceColumn("count(*)") === "1") {
      report.check(false, "aucun objet R2 ne reste sans sa fiche", `à retirer du bucket de dev : ${[state.invoiceKey, state.receiptKey].filter(Boolean).join(", ")}`)
    }
    await stage("fermeture du client MCP", () => state.client?.close())
    for (const name of state.keys) await stage("suppression d'une clé par l'écran", () => deleteKey(name))
    await stage("lignes du passage", () => {
      // L'opportunité restreint la suppression de la facture, du CRA et de la phase
      sql(`
        delete ${ofPeriod};
        delete from freelance."AccountingRate" where id = '${ids.rate}';
        delete from freelance."Invoice" where "opportunityId" = '${ids.opportunity}';
        delete from freelance."ActivityReport" where "opportunityId" = '${ids.opportunity}';
        delete from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}';
        delete from auth.apikey where name like '${prefix} %';
      `)
      const { removed, left } = purgeCrmLeftovers(prefix)
      report.check(left === 0, "aucune ligne du passage ne reste en base", `${removed} retirée(s) en fin de passage`)
    })
    await stage("suppression du dossier temporaire", removeDir)
    await stage("déconnexion de la session admin", async () => {
      const failure = await closeAdmin(session)
      report.check(failure === null, "déconnexion de la session admin", failure ?? "")
    })
  },
)
