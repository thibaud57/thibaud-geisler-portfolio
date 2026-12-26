// Parcours du prévisionnel : douze mois de l'année du jour, un scénario créé, modifié puis supprimé, sa carte recalculée aux
// taux du 1er janvier suivant ; le dernier mois ajustable sans ajustement en place est ajusté puis rendu à la projection, et
// une autre année se lit sans ajustement ni scénario. Les montants attendus se calculent depuis les valeurs saisies.

import { cleanupStage, closeAdmin, flat, frDate, isoDay, one, openAdmin, play, runPrefix, sampleErrors, sql } from "./_common.mjs"

const prefix = runPrefix()
const scenario = `${prefix} scénario`
const ofScenario = `from finances."ForecastScenario" where name like '${prefix}%'`
// La note saisie au passage : un ajustement du même mois posé par ailleurs n'est pas à lui
const ofPassAdjustment = `from finances."ForecastAdjustment" where notes = '${prefix}'`

// Jour de Paris, celui que l'app lit
const [, month, year] = frDate(new Date()).split("/").map(Number)
const thisMonth = month - 1
const nextYear = year + 1
const MONTHS = Array.from({ length: 12 }, (_, index) => new Date(year, index, 1).toLocaleDateString("fr-FR", { month: "long" }))
const capitalized = (text) => `${text[0].toUpperCase()}${text.slice(1)}`
const monthDay = (index) => isoDay(new Date(year, index, 1))

const adjusted = { days: 7.5, dailyRate: 640 }
const adjustedCents = adjusted.days * adjusted.dailyRate * 100
const created = { daysPerWeek: 4, dailyRate: 550, workingDays: 210, leaveDays: 30 }
const modified = { ...created, daysPerWeek: 2.5, dailyRate: 700 }

const french = (value, options) => flat(new Intl.NumberFormat("fr-FR", options).format(value))
const wholeEuros = (cents) => french(cents / 100, { style: "currency", currency: "EUR", maximumFractionDigits: 0 })
const percent = (share, digits) => french(share, { style: "percent", maximumFractionDigits: digits })

const session = await openAdmin({ timeout: 60_000 })
const { page, errors, screens } = session
const state = { target: null, month: "", before: "" }

const count = (of) => Number(one(`select count(*) ${of}`))
const toast = (text) => screens.toasts().filter({ hasText: text }).first().waitFor()
const form = (title) => page.getByRole("dialog", { name: title, exact: true })
const title = (shown) => page.getByRole("heading", { level: 1, name: `Prévisionnel ${shown}`, exact: true })
const scenariosTitle = () => page.getByRole("heading", { name: `Scénarios ${nextYear}`, exact: true })
const card = () => page.locator('main [data-slot="card"]:visible').filter({ has: page.getByText(scenario, { exact: true }) })
const monthRow = (index) => screens.rows().nth(index)
const rowText = async (index) => flat(await monthRow(index).innerText())
const adjustButton = (index) => monthRow(index).getByRole("button", { name: `Ajuster ${MONTHS[index]}`, exact: true })
const field = (scope, name) => scope.getByRole("spinbutton", { name, exact: true })

async function openForecast() {
  await screens.goto("/admin/previsionnel")
  await screens.rows().filter({ hasText: capitalized(MONTHS[11]) }).waitFor()
  await page.waitForTimeout(1500)
}

// L'écran se relit après l'action : la valeur attendue peut suivre le toast
async function shows(locator, text) {
  await locator.filter({ hasText: text }).first().waitFor({ timeout: 15_000 }).catch(() => {})
}

async function cellText(index, header) {
  const headers = (await page.locator("table:visible thead th").allInnerTexts()).map((text) => flat(text).trim())
  return flat(await monthRow(index).locator("td").nth(headers.indexOf(header)).innerText()).trim()
}

// Une année type aux taux lus en base : cotisations et impôt arrondis à l'euro sur le total annuel
function yearFigures({ daysPerWeek, dailyRate, workingDays, leaveDays }) {
  const [contributionBp, taxBp] = one(`
    select "contributionRateBp", "taxProvisionRateBp" from freelance."AccountingRate"
    where "validFrom" <= '${nextYear}-01-01' order by "validFrom" desc limit 1
  `).split("|").map(Number)
  const ceilingCents = Number(one(`
    select "microCeilingCents" from freelance."AccountingRate"
    where "validFrom" <= '${nextYear}-12-31' and "microCeilingCents" is not null order by "validFrom" desc limit 1
  `))
  const days = Math.round(((workingDays - leaveDays) * daysPerWeek * 2) / 5) / 2
  const revenueCents = days * dailyRate * 100
  const levy = (rateBp) => Math.round((days * dailyRate * rateBp) / 10_000) * 100
  const leviesCents = levy(contributionBp) + levy(taxBp)
  const netCents = revenueCents - leviesCents
  const share = revenueCents / ceilingCents
  const ofCeiling = share > 1 ? "au-dessus du plafond micro" : `${percent(share, 0)} du plafond micro`
  return [
    `Jours facturés ${french(days)} j`,
    ["CA encaissé", ceilingCents ? ofCeiling : "", wholeEuros(revenueCents)].filter(Boolean).join(" "),
    `Cotisations et impôt ${percent((contributionBp + taxBp) / 10_000, 2)} ${wholeEuros(leviesCents)}`,
    `Net par mois ${wholeEuros(netCents)} sur l'année ${wholeEuros(Math.round(netCents / 12))}`,
  ]
}

async function fillScenario(scope, values) {
  await field(scope, "Jours par semaine").fill(String(values.daysPerWeek))
  await field(scope, "TJM").fill(String(values.dailyRate))
  await field(scope, "Jours ouvrés").fill(String(values.workingDays))
  await field(scope, "Jours de congés").fill(String(values.leaveDays))
}

async function checkScenario(report, values, label) {
  const stored = sql(`select "daysPerWeek", "dailyRate", "workingDays", "leaveDays" ${ofScenario}`)
  report.check(
    stored === [values.daysPerWeek, values.dailyRate, values.workingDays, values.leaveDays].join("|"),
    `${label} : les hypothèses saisies sont en base`,
    stored,
  )
  const wanted = yearFigures(values)
  await shows(card(), wanted.at(-1).split(" sur l'année ").at(-1))
  const lines = await card().locator('[data-slot="card-content"] > div:not([data-slot="separator"])').allInnerTexts()
  const shown = lines.map((line) => flat(line).trim())
  report.check(
    shown.join() === wanted.join(),
    `${label} : la carte montre les jours, le CA, les retenues et le net attendus`,
    shown.join(" · "),
  )
}

// La relecture peut suivre le toast : rend le dernier texte lu de la ligne
async function rowBecomes(index, wanted) {
  const deadline = Date.now() + 15_000
  let now = await rowText(index)
  while (now !== wanted && Date.now() < deadline) {
    await page.waitForTimeout(500)
    now = await rowText(index)
  }
  return now
}

// Le mois visé ne portait aucun ajustement : celui qui s'y lit ensuite est au passage
const ofAdjustment = () => `from finances."ForecastAdjustment" where month = '${state.month}'`

await play(
  "previsionnel",
  [
    ["écran", async (report) => {
      await openForecast()
      await title(year).waitFor()
      const names = (await page.locator("table:visible tbody tr td:first-child").allInnerTexts()).map((text) => text.trim())
      report.check(names.join() === MONTHS.map(capitalized).join(), "douze lignes, de janvier à décembre", names.join(", "))
      const chosen = flat(await page.getByRole("combobox", { name: "Période" }).innerText())
      report.check(chosen === `${year}, année en cours`, "le sélecteur est sur l'année du jour", chosen)
    }],
    ["scénario créé", async (report) => {
      report.check(
        count(`from freelance."AccountingRate" where "validFrom" <= '${nextYear}-01-01'`) > 0,
        "la base a un taux applicable au 1er janvier suivant",
      )
      await scenariosTitle().waitFor()
      await page.getByRole("button", { name: "Nouveau scénario", exact: true }).click()
      const added = form(`Nouveau scénario ${nextYear}`)
      await added.getByRole("textbox", { name: "Nom", exact: true }).fill(scenario)
      await fillScenario(added, created)
      await screens.save(added)
      await toast("Scénario créé")
      await card().waitFor()
      await checkScenario(report, created, "scénario créé")
    }],
    ["scénario modifié", async (report) => {
      await page.getByRole("button", { name: `Modifier ${scenario}`, exact: true }).click()
      const edited = form(`Modifier ${scenario}`)
      await fillScenario(edited, modified)
      await screens.save(edited)
      await toast("Scénario mis à jour")
      await checkScenario(report, modified, "scénario modifié")
    }],
    ["scénario supprimé", async (report) => {
      await page.getByRole("button", { name: `Supprimer ${scenario}`, exact: true }).click()
      await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer", exact: true }).click()
      await toast("Scénario supprimé")
      await card().waitFor({ state: "detached" })
      report.check(count(ofScenario) === 0, "le scénario supprimé sort de l'écran et de la base")
    }],
    ["mois ajustable", async (report) => {
      await openForecast()
      const buttons = await Promise.all(MONTHS.map((_, index) => adjustButton(index).count()))
      const offered = [...MONTHS.keys()].filter((index) => buttons[index] === 1)
      // Ni facture ni CRA : ces mois s'ajustent à coup sûr, un CRA non envoyé peut en laisser d'autres
      const free = [...MONTHS.keys()].filter((index) => index >= thisMonth).filter(
        (index) =>
          count(`from freelance."Invoice" where month = '${monthDay(index)}'`) === 0 &&
          count(`from freelance."ActivityReport" where month = '${monthDay(index)}' and "workedDays" > 0`) === 0,
      )
      report.check(
        offered.every((index) => index >= thisMonth) && free.every((index) => offered.includes(index)),
        "aucun mois passé ne s'ajuste, chaque mois ouvert sans facture ni CRA s'ajuste",
        offered.map((index) => MONTHS[index]).join(", "),
      )
      // Un ajustement en place n'est pas à ce passage : le mois visé n'en porte aucun
      state.target =
        offered.filter((index) => count(`from finances."ForecastAdjustment" where month = '${monthDay(index)}'`) === 0).at(-1) ??
        null
      if (state.target === null) report.note("aucun mois ajustable sans ajustement en place : ajustement non joué")
    }],
    ["ajustement", async (report) => {
      const { target } = state
      if (target === null) return
      state.before = await rowText(target)
      await adjustButton(target).click()
      const opened = form(`Ajuster ${MONTHS[target]} ${year}`)
      await field(opened, "Jours facturés").fill(String(adjusted.days))
      await field(opened, "TJM").fill(String(adjusted.dailyRate))
      await opened.getByRole("textbox", { name: "Notes", exact: true }).fill(prefix)
      report.check(
        (await opened.getByRole("button", { name: "Revenir à la projection" }).count()) === 0,
        "un mois sans ajustement n'offre pas « Revenir à la projection »",
      )
      state.month = monthDay(target)
      await screens.save(opened)
      await toast("Projection ajustée")
      const stored = sql(`select days, "dailyRate" ${ofAdjustment()}`)
      report.check(stored === `${adjusted.days}|${adjusted.dailyRate}`, "l'ajustement du mois est en base", stored)
      await shows(monthRow(target), wholeEuros(adjustedCents))
      const shown = [await cellText(target, "État"), await cellText(target, "Jours"), await cellText(target, "CA produit")]
      report.check(
        shown.join() === ["Projeté", `${french(adjusted.days)} j`, wholeEuros(adjustedCents)].join(),
        "la ligne montre les jours saisis et leur produit",
        `${MONTHS[target]} : ${shown.join(", ")}`,
      )
      await monthRow(target).locator("td").first().click()
      const detail = form(`${capitalized(MONTHS[target])} ${year}`)
      await detail.waitFor()
      const text = flat(await detail.innerText())
      report.check(
        text.includes("Ajusté à la main") && text.includes(wholeEuros(adjustedCents)),
        "la vue détail dit l'ajustement et son produit",
        text.slice(0, 200),
      )
      await page.keyboard.press("Escape")
      await detail.waitFor({ state: "hidden" })
    }],
    ["retour à la projection", async (report) => {
      const { target } = state
      if (target === null) return
      await adjustButton(target).click()
      const opened = form(`Ajuster ${MONTHS[target]} ${year}`)
      const prefilled = [await field(opened, "Jours facturés").inputValue(), await field(opened, "TJM").inputValue()]
      report.check(
        prefilled.join() === [adjusted.days, adjusted.dailyRate].join(),
        "le formulaire s'ouvre sur l'ajustement en place",
        prefilled.join(", "),
      )
      await opened.getByRole("button", { name: "Revenir à la projection" }).click()
      await toast("Projection rétablie")
      report.check(count(ofAdjustment()) === 0, "l'ajustement sort de la base")
      const now = await rowBecomes(target, state.before)
      report.check(now === state.before, "la ligne retrouve la projection d'avant l'ajustement", now)
    }],
    ["autre année", async (report) => {
      const period = page.getByRole("combobox", { name: "Période" })
      await period.click()
      const offered = (await page.getByRole("option").allInnerTexts()).map((text) => flat(text).trim())
      const other = offered.find((label) => /^\d{4}$/.test(label))
      if (!other) {
        await page.keyboard.press("Escape")
        report.note("le sélecteur n'offre que l'année du jour : changement d'année non joué")
        return
      }
      await page.getByRole("option", { name: other, exact: true }).click()
      await title(other).waitFor()
      const rows = await screens.rows().count()
      const adjustable = await screens.rows().getByRole("button", { name: /^Ajuster / }).count()
      report.check(
        rows === 12 && adjustable === 0 && (await scenariosTitle().count()) === 0,
        "une autre année montre ses douze mois, sans ajustement ni scénario",
        `${other} : ${rows} lignes, ${adjustable} ajustement(s) offert(s)`,
      )
      await period.click()
      await page.getByRole("option", { name: `${year}, année en cours`, exact: true }).click()
      await title(year).waitFor()
      report.check((await scenariosTitle().count()) === 1, "le retour à l'année du jour rend les scénarios")
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    await stage("scénario du passage", () => {
      sql(`delete ${ofScenario}`)
      report.check(count(ofScenario) === 0, "aucun scénario du passage ne reste en base")
    })
    await stage("ajustement du passage", () => {
      sql(`delete ${ofPassAdjustment}`)
      report.check(count(ofPassAdjustment) === 0, "aucun ajustement du passage ne reste en base")
    })
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
