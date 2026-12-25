// Parcours du budget : une dépense trimestrielle liée à une entreprise « Fournisseur » affiche son coût par mois et son
// prochain prélèvement, monte l'indicateur « Par mois » d'autant, reste hors de la vue Pro et retient son entreprise, puis
// se modifie et se supprime avant elle. La base de dev porte d'autres dépenses : l'indicateur se compare, il ne se prédit pas.

import {
  cleanupStage, closeAdmin, factTexts, flat, frDate, one, openAdmin, play, runPrefix, sampleErrors, sql,
} from "./_common.mjs"

const prefix = runPrefix()
const supplier = { name: `Acme Cloud ${prefix}`, slug: `${prefix}-cloud`, type: "Fournisseur" }
const expense = `${prefix} contrat`
const ofExpense = `from finances."Expense" where name like '${prefix}%'`
const ofCompany = `from freelance."Company" where slug like '${prefix}%'`

// Jour de Paris, celui que l'app lit. Premier prélèvement le 15 du mois précédent, un jour que tout mois porte
const [, month, year] = frDate(new Date()).split("/").map(Number)
const firstCharge = new Date(year, month - 2, 15)
const nextCharge = new Date(year, month + 1, 15)

const session = await openAdmin({ timeout: 60_000 })
const { page, errors, screens } = session
const state = { monthlyBefore: 0 }

const count = (of) => Number(one(`select count(*) ${of}`))
const expenseRow = () => screens.rows().filter({ hasText: expense })
const rowText = async () => flat((await expenseRow().textContent()) ?? "")

// Indicateurs et table arrivent ensemble, en différé. Une vue sans ligne n'a ni table ni champ de recherche
async function openBudget(path = "/admin/budget") {
  await screens.goto(path)
  await page.locator('main [data-slot="card"][data-size="sm"]').filter({ hasText: "€" }).first().waitFor()
  // Sans cette attente, une table pas encore rendue passerait pour une dépense absente
  await screens.rows().or(page.locator('main [data-slot="empty"]:visible')).first().waitFor()
  await page.waitForTimeout(1500)
  if ((await screens.rows().count()) > 0) await screens.search(prefix)
}

// L'indicateur « Par mois », en centimes
async function monthlyTotal() {
  const card = (await factTexts(page)).find((text) => text.startsWith("Par mois"))
  return Number(card.replace(/\D/g, ""))
}

const expenseForm = (title) => page.locator('[role="dialog"][data-state="open"]').filter({ hasText: title })

await play(
  "budget",
  [
    ["entreprise", async (report) => {
      await screens.createCompany(supplier)
      report.check(
        count(`${ofCompany} and 'FOURNISSEUR' = any(types)`) === 1,
        "l'entreprise est créée avec le type « Fournisseur »",
      )
    }],
    ["saisie", async (report) => {
      await openBudget()
      state.monthlyBefore = await monthlyTotal()
      await page.getByRole("button", { name: "Nouvelle dépense" }).first().click()
      const form = expenseForm("Nouvelle dépense")
      await form.getByRole("textbox", { name: "Nom", exact: true }).fill(expense)
      await screens.choose(form, "Entreprise", supplier.name, supplier.name)
      await form.getByRole("radio", { name: "Perso" }).check()
      await screens.choose(form, "Fréquence", "Trimestriel")
      await form.getByRole("spinbutton", { name: "Montant", exact: true }).fill("240")
      await screens.pickDay(form.locator('button[id$="-firstChargeOn"]'), firstCharge)
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Dépense créée" }).first().waitFor()
      await screens.search(prefix)
      await expenseRow().waitFor()
      const row = await rowText()
      report.check(
        [supplier.name, "240,00 €", "80,00 €", "960 €"].every((part) => row.includes(part)),
        "la ligne montre l'entreprise, le montant, le coût par mois et par an",
        row,
      )
      const due = frDate(nextCharge)
      report.check(row.includes(due), "son prochain prélèvement tombe trois mois après le premier", `attendu ${due}`)
      const raise = (await monthlyTotal()) - state.monthlyBefore
      report.check(raise === 8000, "l'indicateur « Par mois » monte du coût par mois de la dépense", `${raise} centimes`)
    }],
    ["vue pro", async (report) => {
      await openBudget("/admin/budget/pro")
      report.check((await expenseRow().count()) === 0, "la dépense Perso est absente de la vue Pro")
      const submenu = page.locator('[data-slot="sidebar-menu-sub"]').filter({ has: page.locator('a[href="/admin/budget/pro"]') })
      const entries = (await submenu.locator("a").allTextContents()).join(", ")
      report.check(entries === "Tout, Perso, Pro, Prêts", "le sous-menu de Budget liste ses vues", entries)
    }],
    ["entreprise retenue", async (report) => {
      await screens.openList("/admin/entreprises")
      await screens.search(prefix)
      await screens.rows().filter({ hasText: supplier.name }).getByRole("button", { name: /^Supprimer/ }).click()
      const confirmation = page.getByRole("alertdialog")
      await confirmation.getByRole("button", { name: "Supprimer", exact: true }).click()
      await confirmation.getByText("Dépenses :").waitFor()
      const refusal = flat(await confirmation.innerText())
      report.check(
        refusal.includes(`Dépenses : ${expense}.`) && count(ofCompany) === 1,
        "la suppression de l'entreprise est refusée et nomme la dépense",
        refusal.slice(0, 200),
      )
      await confirmation.getByRole("button", { name: "Annuler" }).click()
    }],
    ["modification", async (report) => {
      await openBudget()
      await expenseRow().getByRole("button", { name: `Modifier ${expense}` }).click()
      const form = expenseForm(`Modifier ${expense}`)
      await form.getByRole("spinbutton", { name: "Montant", exact: true }).fill("300")
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Dépense mise à jour" }).first().waitFor()
      await expenseRow().filter({ hasText: "100,00 €" }).waitFor()
      const row = await rowText()
      report.check(
        ["300,00 €", "100,00 €", "1 200 €"].every((part) => row.includes(part)),
        "le nouveau montant recalcule les coûts de la ligne",
        row,
      )
      const raise = (await monthlyTotal()) - state.monthlyBefore
      report.check(raise === 10000, "l'indicateur « Par mois » suit le nouveau montant", `${raise} centimes`)
    }],
    ["suppression", async (report) => {
      await screens.deleteRow("/admin/budget", expense)
      await openBudget()
      report.check(
        count(ofExpense) === 0 && (await monthlyTotal()) === state.monthlyBefore,
        "la dépense supprimée sort de la base, « Par mois » revient à sa valeur de départ",
      )
      await screens.deleteRow("/admin/entreprises", supplier.name)
      report.check(count(ofCompany) === 0, "son entreprise se supprime alors")
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    await cleanupStage(report)("lignes du passage", () => {
      // La dépense d'abord : elle restreint la suppression de son entreprise
      sql(`delete ${ofExpense}; delete ${ofCompany}`)
      report.check(count(ofExpense) + count(ofCompany) === 0, "aucune ligne du passage ne reste en base")
    })
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
