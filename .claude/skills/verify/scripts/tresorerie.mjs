// Parcours de la trésorerie : un compte de 1 000,00 € créé sur un nouvel établissement fait monter d'autant le solde total
// et le disponible, se lit dans sa vue détail et retient son établissement. Son solde se relève, une ligne d'épargne ouvre
// son placement dans Investissement, puis le compte et l'établissement se suppriment. La base porte déjà des données :
// seuls des écarts se lisent et aucun total n'est affiché.

import {
  BASE, cleanupStage, closeAdmin, dayFromNow, flat, frDate, isoDay, one, openAdmin, play, runPrefix, sampleErrors, sql,
} from "./_common.mjs"

const prefix = runPrefix()
const institution = { name: `Globex Banque ${prefix}`, slug: `${prefix}-banque`, type: "Établissement financier" }
const account = `${prefix} compte`
const savings = `${prefix} livret`
const placementId = `${prefix}-placement`
const ofAccount = `from finances."BankAccount" where name like '${prefix}%'`
const ofPlacement = `from finances."Placement" where name like '${prefix}%'`
const ofCompany = `from freelance."Company" where slug like '${prefix}%'`

// Jour de Paris, celui que l'app lit
const [day, month, year] = frDate(new Date()).split("/").map(Number)
const today = new Date(year, month - 1, day)
const openingCents = 100_000
const raisedCents = 125_050
const savingsCents = 250_000

const euros = (cents) => flat(new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(cents / 100))

const session = await openAdmin({ timeout: 60_000 })
const { page, errors, screens } = session
const state = { before: null }

const count = (of) => Number(one(`select count(*) ${of}`))
const rowOf = (name) => screens.rows().filter({ hasText: name })
const form = (title) => page.getByRole("dialog", { name: title, exact: true })
const toast = (text) => screens.toasts().filter({ hasText: text }).first().waitFor()
const balanceField = (scope) => scope.getByRole("textbox", { name: "Solde", exact: true })
const storedBalance = () => sql(`select "balanceCents", "balanceOn" ${ofAccount}`)
const modifyOrDelete = (name) => rowOf(name).getByRole("button", { name: /^(Modifier|Supprimer)/ })

// « Solde total » et « Disponible » en centimes. Sans recherche : la table n'est lue qu'une fois les indicateurs rendus
async function totals() {
  await screens.openTable("/admin/tresorerie")
  const cards = await screens.amountFacts()
  const centsOf = (label) => {
    const text = cards.find((card) => card.startsWith(label)) ?? ""
    const amount = new RegExp(`^${label}\\s*(−?)\\s*(\\d[\\d ]*),(\\d{2}) €`).exec(text)
    if (!amount) throw new Error(`indicateur « ${label} » illisible`)
    const [, minus, whole, cents] = amount
    return (minus ? -1 : 1) * Number(`${whole.replaceAll(" ", "")}${cents}`)
  }
  return { total: centsOf("Solde total"), available: centsOf("Disponible") }
}

async function checkRise(report, cents, label) {
  const now = await totals()
  const total = now.total - state.before.total
  const available = now.available - state.before.available
  report.check(
    total === cents && available === cents,
    label,
    `attendu ${euros(cents)}, solde total ${euros(total)}, disponible ${euros(available)}`,
  )
}

// Le placement et son relevé du jour se sèment : leur saisie appartient au scénario `investissement`
function seedSavings() {
  const companyId = one(`select id ${ofCompany}`)
  sql(`
    insert into finances."Placement" (id, name, "companyId", category, vehicle, "updatedAt")
    values ('${placementId}', '${savings}', '${companyId}', 'EPARGNE', 'Livret réglementé', now());
    insert into finances."PlacementStatement" (id, "placementId", "on", "valueCents", "updatedAt")
    values ('${prefix}-releve', '${placementId}', '${isoDay(today)}', ${savingsCents}, now())
  `)
}

await play(
  "tresorerie",
  [
    ["établissement", async (report) => {
      state.before = await totals()
      await screens.createCompany(institution)
      report.check(
        count(`${ofCompany} and 'ETABLISSEMENT_FINANCIER' = any(types)`) === 1,
        "l'entreprise est créée avec le type « Établissement financier »",
      )
    }],
    ["compte", async (report) => {
      await screens.openTable("/admin/tresorerie")
      await page.getByRole("button", { name: "Nouveau compte" }).first().click()
      const added = form("Nouveau compte")
      await added.getByRole("textbox", { name: "Nom", exact: true }).fill(account)
      await screens.choose(added, "Banque", institution.name, institution.name)
      await screens.choose(added, "Type", "Pro")
      await balanceField(added).fill(String(openingCents / 100))
      await screens.save(added)
      await toast("Compte créé")
      await screens.search(prefix)
      await rowOf(account).waitFor()
      const row = flat(await rowOf(account).innerText())
      report.check(
        [institution.name, "Pro", euros(openingCents), frDate(today)].every((part) => row.includes(part)),
        "la ligne montre le compte, sa banque, son type, son solde et la date du relevé",
        row,
      )
      const stored = storedBalance()
      report.check(stored === `${openingCents}|${isoDay(today)}`, "le solde s'écrit au jour même", stored)
      await checkRise(report, openingCents, "le solde total et le disponible montent du solde du compte")
    }],
    ["détail", async (report) => {
      await screens.search(prefix)
      await rowOf(account).click()
      const detail = form(account)
      await detail.waitFor()
      const shown = flat(await detail.innerText())
      report.check(
        shown.includes(institution.name) && shown.includes(`${euros(openingCents)} au `),
        "la vue détail montre la banque et le solde daté",
        shown.slice(0, 200),
      )
      await page.keyboard.press("Escape")
      await detail.waitFor({ state: "hidden" })
    }],
    ["établissement retenu", async (report) => {
      await screens.openList("/admin/entreprises")
      await screens.search(prefix)
      await rowOf(institution.name).getByRole("button", { name: /^Supprimer/ }).click()
      const confirmation = page.getByRole("alertdialog")
      await confirmation.getByRole("button", { name: "Supprimer", exact: true }).click()
      await confirmation.getByText("Comptes :").waitFor()
      const refusal = flat(await confirmation.innerText())
      report.check(
        refusal.includes(`Comptes : ${account}.`) && count(ofCompany) === 1,
        "la suppression de l'établissement est refusée et nomme le compte",
        refusal.slice(0, 200),
      )
      await confirmation.getByRole("button", { name: "Annuler" }).click()
    }],
    ["nouveau solde", async (report) => {
      // Un relevé ancien : la date qui passe à aujourd'hui se distingue de celle enregistrée
      const read = dayFromNow(-40)
      sql(`update finances."BankAccount" set "balanceOn" = '${isoDay(read)}' where name = '${account}'`)
      await screens.openTable("/admin/tresorerie", prefix)
      await rowOf(account).getByRole("button", { name: `Modifier ${account}` }).click()
      const edited = form(`Modifier ${account}`)
      const statedOn = async () => flat(await edited.locator('button[id$="-balanceOn"]').innerText()).trim()
      const raised = (raisedCents / 100).toFixed(2).replace(".", ",")
      const shown = [await statedOn()]
      for (const typed of [raised, String(openingCents / 100), raised]) {
        await balanceField(edited).fill(typed)
        shown.push(await statedOn())
      }
      report.check(
        shown.join() === [frDate(read), frDate(today), frDate(read), frDate(today)].join(),
        "« Relevé le » passe à aujourd'hui quand le solde change et retrouve sa date quand il est remis",
        shown.join(", "),
      )
      await screens.save(edited)
      await toast("Compte mis à jour")
      const stored = storedBalance()
      report.check(stored === `${raisedCents}|${isoDay(today)}`, "le nouveau solde remplace l'ancien", stored)
      await checkRise(report, raisedCents, "le solde total et le disponible suivent le nouveau solde")
    }],
    ["épargne", async (report) => {
      seedSavings()
      await checkRise(report, raisedCents + savingsCents, "l'épargne de sécurité s'ajoute au solde total et au disponible")
      await screens.search(prefix)
      const row = flat(await rowOf(savings).innerText())
      const offered = await modifyOrDelete(savings).count()
      report.check(
        row.includes("Épargne") && row.includes(euros(savingsCents)) && offered === 0,
        "la ligne d'épargne n'offre ni modification ni suppression",
        `${offered} bouton(s) | ${row}`,
      )
      await rowOf(savings).click()
      await page.waitForURL(`${BASE}/admin/investissement?detail=${placementId}`)
      await form(savings).waitFor()
      report.check(true, "la ligne d'épargne ouvre son placement dans Investissement")
    }],
    ["suppression", async (report) => {
      await screens.deleteRow("/admin/tresorerie", account)
      report.check(count(ofAccount) === 0, "le compte supprimé sort de la base")
      await checkRise(report, savingsCents, "le compte supprimé sort du solde total et du disponible")
      await screens.deleteRow("/admin/investissement", savings)
      await screens.deleteRow("/admin/entreprises", institution.name)
      report.check(count(ofCompany) === 0, "son établissement se supprime alors")
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    await stage("lignes du passage", () => {
      // Le compte et le placement d'abord : tous deux restreignent la suppression de leur établissement
      sql(`delete ${ofAccount}; delete ${ofPlacement}; delete ${ofCompany}`)
      report.check(
        count(ofAccount) + count(ofPlacement) + count(ofCompany) === 0,
        "aucune ligne du passage ne reste en base",
      )
    })
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
