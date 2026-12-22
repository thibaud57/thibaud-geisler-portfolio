// Parcours de l'écran « Suivi mission » d'un client actif (mission apportée par une ESN) : phase avec bon de commande non
// signé déposé en PDF, date de signature, ouverture du fichier, refus de supprimer la pièce pointée, puis suppression de la
// phase et de la pièce (et de son objet R2 de dev). Vérifie aussi le lien depuis l'opportunité et la carte de l'accueil.
// Tout porte le préfixe du passage.

import {
  BASE, dayFromNow, factTexts, isoDay, one, play, runPrefix, sql, purgeCrmLeftovers, openAdmin, closeAdmin, sampleErrors,
} from "./_common.mjs"

const prefix = runPrefix()
const names = {
  client: `Acme ${prefix}`,
  esn: `Globex ${prefix}`,
  opportunity: `${prefix} mission`,
  seedPhase: `${prefix} BDC T1`,
  phase: `${prefix} BDC T2`,
  reference: `BC-${prefix}`,
  file: `${prefix}-bdc.pdf`,
}
// Ids lisibles sous le préfixe : le client se retrouve par son id dans l'adresse de sa page
const ids = { client: `${prefix}-acme`, esn: `${prefix}-globex`, opportunity: `${prefix}-mission` }

const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n")
// Un statut est rendu en capitales par le style : textContent lit le texte du DOM. La colonne Pièce contractuelle écrit « à signer » en minuscules
const IS_TO_SIGN = /À signer/
const IS_UPCOMING = /À venir/

const session = await openAdmin({ timeout: 60_000 })
const { page, context, errors, screens } = session

// Un jour chargé d'événements réels range les suivants dans son « +N autres » : la puce s'y cherche quand la cellule ne la montre pas
async function agendaChip(text) {
  const visible = page.locator('[data-slot="event-calendar-event"]').filter({ hasText: text, visible: true })
  if (await visible.count()) return visible.first()
  for (const more of await page.locator('[data-slot="event-calendar-more"]').filter({ visible: true }).all()) {
    await more.click()
    const listed = page.locator('[data-slot="event-calendar-more-popover"] [data-slot="event-calendar-event"]').filter({ hasText: text })
    if (await listed.count()) return listed.first()
    await page.keyboard.press("Escape")
  }
  return visible.first()
}
const state = { documentId: "", fileHref: "" }

const phaseRow = () => screens.rows().filter({ hasText: names.phase })
const documentRow = () => page.locator("li").filter({ hasText: names.reference })
const phaseCount = () => Number(one(`select count(*) from freelance."MissionPhase" where label = '${names.phase}'`))
const documentsOf = () =>
  sql(`select id, coalesce("fileKey", '') from freelance."ContractDocument" where "companyId" in ('${ids.client}', '${ids.esn}')`)
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [id, key] = line.split("|")
      return { id, key }
    })

async function openMission(query = "") {
  await screens.goto(`/admin/missions/${ids.client}${query}`)
  await page.getByRole("heading", { level: 1, name: names.client }).waitFor()
  // Hydratation avant le premier clic
  await page.waitForTimeout(1500)
}

async function confirmDelete() {
  await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer", exact: true }).click()
}

async function deleteDocument() {
  await documentRow().getByRole("button", { name: /^Supprimer/ }).click()
  await confirmDelete()
  await screens.toasts().filter({ hasText: "Pièce supprimée" }).first().waitFor()
}

await play(
  "suivi-mission",
  [
    ["préparation", async (report) => {
      const today = isoDay(dayFromNow(0))
      sql(`
        insert into freelance."Company" (id, slug, name, types, sectors, "updatedAt")
          values ('${ids.client}', '${prefix}-acme', '${names.client}', '{CLIENT_FINAL}', '{}', now()),
                 ('${ids.esn}', '${prefix}-globex', '${names.esn}', '{ESN_RECRUTEMENT}', '{}', now());
        insert into freelance."Opportunity" (id, title, status, contract, "clientId", "intermediaryId", "updatedAt")
          values ('${ids.opportunity}', '${names.opportunity}', 'ACCEPTEE', 'FREELANCE', '${ids.client}', '${ids.esn}', now());
        insert into freelance."MissionPhase" (id, label, "startDate", "endDate", "dailyRate", "soldDays", "opportunityId", "contractorId", "updatedAt")
          values ('${prefix}-phase', '${names.seedPhase}', '${isoDay(dayFromNow(-10))}', '${isoDay(dayFromNow(20))}', 600, 40,
                  '${ids.opportunity}', '${ids.esn}', now());
      `)
      const seeded = one(`select count(*) from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}'`)
      report.check(seeded === "1", "client, ESN, opportunité acceptée et phase du jour semés", `${names.client} via ${names.esn}, ${today}`)
    }],
    ["menu", async (report) => {
      await screens.goto("/admin")
      await page.waitForTimeout(1500)
      await page.getByRole("link", { name: names.client }).first().click()
      await page.waitForURL(new RegExp(`/admin/missions/${ids.client}`))
      await page.getByRole("heading", { level: 1, name: names.client }).waitFor()
      // Next garde la page quittée dans le DOM, masquée : seul le badge visible compte (la carte de l'accueil porte le même)
      const via = await page.getByText(`via ${names.esn}`, { exact: true }).filter({ visible: true }).count()
      report.check(via === 1, "le menu Suivi mission ouvre la page du client : h1 à son nom, badge « via » son intermédiaire", page.url().replace(BASE, ""))
    }],
    ["faits", async (report) => {
      // Quatre cartes, sans la pièce : la phase du jour sous le rôle, rien de facturé sans CRA envoyé
      const facts = await factTexts(page)
      const [role, period, rate, rhythm] = facts
      report.check(
        facts.length === 4 && role.startsWith("Rôle") && role.includes(names.seedPhase) && period.startsWith("Période") &&
          rate.startsWith("TJM") && /600\s€/.test(rate) && !rate.includes("facturés") && rhythm.startsWith("Rythme"),
        "les faits : Rôle avec la phase en cours, Période, TJM sans total facturé, Rythme",
        facts.join(" / "),
      )
    }],
    ["nouvelle phase", async (report) => {
      await openMission()
      await page.getByRole("button", { name: "Nouvelle phase" }).click()
      const form = screens.dialog()
      await form.getByRole("textbox", { name: "Phase", exact: true }).fill(names.phase)
      const contractor = await form.getByRole("combobox", { name: "Cocontractant", exact: true }).innerText()
      await screens.pickDay(form.locator('button[id$="-startDate"]'), dayFromNow(30))
      await screens.pickDay(form.locator('button[id$="-endDate"]'), dayFromNow(50))
      await form.getByRole("spinbutton", { name: "TJM", exact: true }).fill("620")
      await form.getByRole("spinbutton", { name: "Jours vendus", exact: true }).fill("20")
      await screens.choose(form, "Pièce contractuelle", "Déposer une nouvelle pièce")
      await screens.choose(form, "Type", "Bon de commande")
      await form.getByRole("textbox", { name: "Référence", exact: true }).fill(names.reference)
      await form.locator("input[type=file]").setInputFiles({ name: names.file, mimeType: "application/pdf", buffer: PDF })
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Phase créée" }).first().waitFor()
      await form.waitFor({ state: "hidden" })
      await phaseRow().waitFor()
      report.check(contractor.includes(names.esn), "le cocontractant proposé est l'intermédiaire de l'opportunité", contractor)
      const row = (await phaseRow().textContent()) ?? ""
      report.check(IS_TO_SIGN.test(row), "la phase créée avec un bon de commande non signé est « À signer »", row.replace(/\s+/g, " ").slice(0, 160))
      const card = (await documentRow().textContent()) ?? ""
      const [document] = documentsOf()
      state.documentId = document?.id ?? ""
      report.check(
        documentsOf().length === 1 && document.key !== "" && card.includes(`Bon de commande ${names.reference}`) && card.includes("à signer"),
        "la card Pièces liste le bon de commande à signer, fichier déposé",
        card.replace(/\s+/g, " ").slice(0, 160),
      )
    }],
    ["signature", async (report) => {
      await openMission()
      await phaseRow().getByRole("button", { name: `Modifier ${names.phase}` }).click()
      const form = screens.dialog()
      await screens.pickDay(form.locator('button[id$="-signedAt"]'), dayFromNow(0))
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Phase mise à jour" }).first().waitFor()
      await form.waitFor({ state: "hidden" })
      // Rechargement : la lecture est celle de la base, pas l'état du formulaire
      await openMission()
      const row = (await phaseRow().textContent()) ?? ""
      const signedAt = one(`select "signedAt" from freelance."ContractDocument" where id = '${state.documentId}'`)
      // La période commence dans 30 jours : le statut déduit est « À venir », pas « En cours »
      report.check(
        signedAt !== "" && IS_UPCOMING.test(row) && !IS_TO_SIGN.test(row),
        "« Signé le » renseigné depuis la phase : elle n'est plus « À signer », période à venir donc « À venir »",
        `signée le ${signedAt}`,
      )
    }],
    ["fichier", async (report) => {
      const link = page.getByRole("link", { name: /^Ouvrir / })
      state.fileHref = (await link.getAttribute("href")) ?? ""
      const response = await context.request.get(`${BASE}${state.fileHref}`)
      const body = (await response.body()).toString("latin1")
      report.check(
        (await link.count()) === 1 && response.status() === 200 && body.startsWith("%PDF"),
        "le lien de la card Pièces ouvre le fichier déposé avec la session",
        `${response.status()} ${state.fileHref.replace(/^\/admin\/api\/assets\//, "")}`,
      )
    }],
    ["suppression refusée", async (report) => {
      await documentRow().getByRole("button", { name: /^Supprimer/ }).click()
      await confirmDelete()
      const alert = page.getByRole("alertdialog")
      await alert.getByText("Une phase pointe cette pièce.").waitFor()
      const toasted = await screens.toasts().filter({ hasText: "Pièce supprimée" }).count()
      await alert.getByRole("button", { name: "Annuler" }).click()
      await alert.waitFor({ state: "hidden" })
      report.check(
        toasted === 0 && documentsOf().length === 1,
        "la suppression de la pièce pointée par une phase affiche son refus, sans toast, rien n'est supprimé",
        `${documentsOf().length} pièce(s) en base`,
      )
    }],
    ["suppression de la phase puis de la pièce", async (report) => {
      await phaseRow().getByRole("button", { name: `Supprimer ${names.phase}` }).click()
      await confirmDelete()
      await screens.toasts().filter({ hasText: "Phase supprimée" }).first().waitFor()
      report.check(phaseCount() === 0 && documentsOf().length === 1, "la phase est supprimée, sa pièce reste chez le cocontractant", `${documentsOf().length} pièce(s) en base`)
      await deleteDocument()
      const gone = await context.request.get(`${BASE}${state.fileHref}`)
      report.check(documentsOf().length === 0, "la pièce, plus pointée, est supprimée", `${documentsOf().length} pièce(s) en base`)
      report.check(gone.status() === 404, "l'objet du bucket R2 est supprimé avec la pièce", `${gone.status()} sur l'ancien lien`)
    }],
    ["lien depuis l'opportunité", async (report) => {
      await screens.openForm(`/admin/opportunites/${ids.opportunity}`)
      const link = page.getByRole("link", { name: "Suivi de mission" })
      const href = (await link.getAttribute("href")) ?? ""
      await link.click()
      await page.waitForURL(new RegExp(`/admin/missions/${ids.client}\\?mission=${ids.opportunity}$`))
      await page.getByRole("heading", { level: 1, name: names.client }).waitFor()
      report.check(href === `/admin/missions/${ids.client}?mission=${ids.opportunity}`, "le bouton « Suivi de mission » de l'opportunité acceptée mène à la page du client, mission choisie", href)
    }],
    ["accueil", async (report) => {
      await screens.goto("/admin")
      const card = page.locator('[data-slot="mission-card"]').filter({ hasText: names.client, visible: true })
      await card.waitFor()
      // Hydratation avant le premier clic
      await page.waitForTimeout(1500)
      const text = (await card.innerText()).replace(/\s+/g, " ")
      const month = new Date().toLocaleDateString("fr-FR", { month: "long", timeZone: "Europe/Paris" })
      // Les jours consommés vivent dans l'anneau, nommé par son infobulle.
      const ring = await card.getByRole("img", { name: "0 / 40 j consommés" }).count()
      report.check(
        text.includes(`via ${names.esn}`) && text.includes(names.seedPhase) && ring === 1 &&
          text.includes("0 chantier en cours") && text.includes(`CRA ${month} : à créer`),
        "la carte de la mission : badge via l'ESN, phase du jour, jours consommés, chantiers et CRA du mois à créer",
        text,
      )
      const missionUrl = `/admin/missions/${ids.client}?mission=${ids.opportunity}`
      await card.click()
      await page.getByRole("heading", { level: 1, name: names.client }).waitFor()
      report.check(page.url().endsWith(missionUrl), "un clic sur la carte ouvre la page de la mission", page.url().replace(BASE, ""))
      await screens.goto("/admin")
      await page.locator('[data-slot="event-calendar-month-view"]').waitFor()
      await page.waitForTimeout(1500)
      const chip = await agendaChip(`CRA ${month} à envoyer · ${names.client}`)
      await chip.click()
      const reportsUrl = `/admin/missions/${ids.client}/cra?mission=${ids.opportunity}`
      await page.waitForURL((url) => url.href.endsWith(reportsUrl))
      report.check(page.url().endsWith(reportsUrl), "l'agenda porte le CRA du mois à envoyer, qui ouvre l'onglet CRA de la mission", page.url().replace(BASE, ""))
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    // Phases d'abord : une phase qui pointe une pièce en refuse la suppression
    sql(`delete from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}'`)
    // Une pièce qui reste (échec en cours de route) part par l'app, qui supprime aussi son objet R2
    if (documentsOf().length > 0) {
      try {
        await openMission()
        await deleteDocument()
      } catch (error) {
        report.note(`suppression de la pièce par l'app impossible : ${String(error).split("\n")[0]}`)
      }
    }
    const remaining = documentsOf()
    if (remaining.length > 0) {
      sql(`delete from freelance."ContractDocument" where id in (${remaining.map(({ id }) => `'${id}'`).join(", ")})`)
      const keys = remaining.map(({ key }) => key).filter(Boolean)
      report.check(keys.length === 0, "aucun objet R2 ne reste sans sa pièce", keys.length ? `à retirer du bucket de dev : ${keys.join(", ")}` : "")
    }
    const purged = purgeCrmLeftovers(prefix)
    const left = purged.left + documentsOf().length + Number(one(`select count(*) from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}'`))
    report.check(left === 0, "aucune ligne du passage ne reste en base", `${purged.removed} retirée(s) en fin de passage`)
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
