// Parcours des chantiers d'un client actif : création, glisser de Backlog à En cours, puis dans le détail tâches, epics
// (création, nom déjà pris, tâche rangée, suppression qui garde les tâches), chantier lié et point ouvert résolu. La
// suppression du chantier emporte ses epics et ses tâches. Tout porte le préfixe du passage.

import {
  dayFromNow, isoDay, one, play, runPrefix, sql, purgeCrmLeftovers, openAdmin, closeAdmin, sampleErrors,
} from "./_common.mjs"

const prefix = runPrefix()
const names = {
  client: `Acme ${prefix}`,
  esn: `Globex ${prefix}`,
  opportunity: `${prefix} mission`,
  seedPhase: `${prefix} BDC T1`,
  workstream: `${prefix} Refonte du moteur de recherche`,
  taskA: "Brancher la file d'événements",
  taskB: "Mesurer la charge",
  linked: `${prefix} Migration des index`,
  epicA: "Mesure",
  epicB: "Refonte",
  epicTask: "Rapport de charge",
  openPoint: "Accès à l'environnement de préproduction",
  resolution: "Accès ouvert par l'équipe infra de Globex",
}
// Ids lisibles sous le préfixe : le client se retrouve par son id dans l'adresse de sa page
const ids = { client: `${prefix}-acme`, esn: `${prefix}-globex`, opportunity: `${prefix}-mission` }

const session = await openAdmin({ timeout: 60_000 })
const { page, errors, screens } = session
const state = { id: "" }

const workstreamRow = () => screens.rows().filter({ hasText: names.workstream })
// La modale du détail : la saisie d'un popover ou le formulaire ne portent pas le titre du chantier
const detail = () => page.locator('[role="dialog"][data-state="open"]').filter({ hasText: names.workstream }).first()
const epicButton = (name) => detail().getByRole("button", { name, exact: true })
// La section d'un epic : sa ligne et ses tâches
const epicSection = (name) => detail().locator('[data-slot="collapsible"]').filter({ has: page.getByRole("button", { name, exact: true }) })
const workstreamCount = () => Number(one(`select count(*) from freelance."Workstream" where title = '${names.workstream}'`))
const epicNames = () => one(`select coalesce(string_agg(name, ',' order by "createdAt" desc), '') from freelance."WorkstreamEpic" where "workstreamId" = '${state.id}'`)
const epicOfTask = (label) => one(`select coalesce(e.name, '') from freelance."WorkstreamTask" t left join freelance."WorkstreamEpic" e on e.id = t."epicId" where t."workstreamId" = '${state.id}' and t.label = '${label}'`)
const rowText = async () => ((await workstreamRow().textContent()) ?? "").replace(/\s+/g, " ")

async function openMission(query = "") {
  await screens.goto(`/admin/missions/${ids.client}${query}`)
  // Le détail ouvert par `?detail=` rend la page `aria-hidden` : son titre n'est plus trouvable par rôle
  await (query.includes("detail=")
    ? detail().waitFor()
    : page.getByRole("heading", { level: 1, name: names.client }).waitFor())
  // Hydratation avant le premier clic
  await page.waitForTimeout(1500)
}

const openDetail = () => openMission(`?detail=${state.id}`)

const showBoard = () => page.getByRole("tab", { name: "Board" }).click()

async function addItem(label, text) {
  const field = detail().getByRole("textbox", { name: label, exact: true })
  await field.fill(text)
  // Deux Entrée de suite : la seconde, pendant l'envoi, ne crée pas de doublon
  await field.press("Enter")
  await field.press("Enter")
}

async function confirmDelete() {
  await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer", exact: true }).click()
}

async function deleteWorkstream() {
  await workstreamRow().getByRole("button", { name: `Supprimer ${names.workstream}` }).click()
  await confirmDelete()
  await screens.toasts().filter({ hasText: "Chantier supprimé" }).first().waitFor()
}

async function createEpic(name) {
  await detail().getByRole("button", { name: "Nouvel epic" }).click()
  const field = detail().getByRole("textbox", { name: "Nom de l'epic" })
  await field.fill(name)
  await field.press("Enter")
}

await play(
  "chantiers-mission",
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
        insert into freelance."Workstream" (id, title, status, priority, types, "takenOn", "opportunityId", "updatedAt")
          values ('${prefix}-linked', '${names.linked}', 'BACKLOG', 'BASSE', '{INFRA}', '${today}', '${ids.opportunity}', now());
      `)
      const seeded = one(`select count(*) from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}'`)
      report.check(seeded === "1", "client, ESN, opportunité acceptée et phase du jour semés", `${names.client} via ${names.esn}, ${today}`)
    }],
    ["création", async (report) => {
      await openMission()
      await page.getByRole("button", { name: "Nouveau chantier" }).click()
      // Par son titre : `dialog()` vise la dernière couche ouverte, la liste du combobox « Type » prendrait sa place
      const form = page.locator('[role="dialog"][data-state="open"]').filter({ has: page.getByRole("heading", { name: "Nouveau chantier" }) })
      await form.getByRole("textbox", { name: "Titre", exact: true }).fill(names.workstream)
      await screens.choose(form, "Priorité", "Haute")
      await form.getByRole("combobox", { name: "Type", exact: true }).click()
      await page.getByRole("option", { name: "Architecture" }).click()
      await page.getByRole("option", { name: "Développement" }).click()
      // Un clic sur le titre referme la liste sans fermer la modale, ce que ferait Échap
      await form.getByRole("heading").first().click()
      await form.getByRole("spinbutton", { name: "Estimation (j)", exact: true }).fill("8")
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Chantier créé" }).first().waitFor()
      await form.waitFor({ state: "hidden" })
      await workstreamRow().waitFor()
      state.id = one(`select id from freelance."Workstream" where title = '${names.workstream}'`)
      const saved = one(
        `select status || '|' || priority || '|' || "estimatedDays" || '|' || array_to_string(array(select t from unnest(types) t order by t), ',')
           from freelance."Workstream" where id = '${state.id}'`,
      )
      report.check(
        saved === "BACKLOG|HAUTE|8|ARCHITECTURE,DEVELOPPEMENT",
        "le chantier est créé en Backlog, priorité Haute, types Architecture et Développement, estimation 8",
        saved,
      )
      const row = await rowText()
      // Sans tâche, la colonne Tâches ne montre aucun anneau.
      const rings = await workstreamRow().getByRole("img", { name: /^Tâches/ }).count()
      report.check(/Backlog/.test(row) && rings === 0, "la table le montre en Backlog, sans anneau de tâches", `${row.slice(0, 120)} · ${rings} anneau(x)`)
      await openDetail()
      const template = await detail().getByRole("heading", { name: /Contexte/ }).count()
      report.check(template === 1, "son détail montre le titre du gabarit : Contexte", `${template} titre(s)`)
    }],
    ["board", async (report) => {
      await openMission()
      await showBoard()
      await screens.dragCard(names.workstream, "EN_COURS")
      await screens.toasts().filter({ hasText: "Chantier déplacé" }).first().waitFor()
      const saved = await screens.eventually(() => one(`select status from freelance."Workstream" where id = '${state.id}'`) === "EN_COURS")
      report.check(saved, "glissé de Backlog à En cours : toast « Chantier déplacé », statut enregistré", one(`select status from freelance."Workstream" where id = '${state.id}'`))
      await openMission()
      await showBoard()
      await screens.column("EN_COURS").getByText(names.workstream).waitFor()
      const inBacklog = await screens.column("BACKLOG").getByText(names.workstream).count()
      report.check(inBacklog === 0, "après rechargement, la carte reste dans la colonne En cours", `${inBacklog} carte(s) en Backlog`)
    }],
    ["tâches", async (report) => {
      await openDetail()
      await addItem("Nouvelle tâche", names.taskA)
      await detail().getByRole("checkbox", { name: names.taskA }).waitFor()
      await addItem("Nouvelle tâche", names.taskB)
      await detail().getByRole("checkbox", { name: names.taskB }).waitFor()
      await detail().getByRole("checkbox", { name: names.taskA }).check()
      const saved = await screens.eventually(() => one(`select count(*) from freelance."WorkstreamTask" where "workstreamId" = '${state.id}' and "doneOn" is not null`) === "1")
      const tasks = one(`select count(*) from freelance."WorkstreamTask" where "workstreamId" = '${state.id}'`)
      report.check(tasks === "2", "une double Entrée n'ajoute qu'une tâche", `${tasks} tâche(s) pour deux ajouts`)
      const decoration = await detail().locator("label", { hasText: names.taskA }).evaluate((label) => getComputedStyle(label).textDecorationLine)
      report.check(saved && decoration.includes("line-through"), "deux tâches ajoutées, la première cochée : libellé barré, fait enregistré", decoration)
      const counter = detail().getByText(/1 sur 2/).first()
      await counter.waitFor()
      const counterText = ((await counter.textContent()) ?? "").replace(/\s+/g, " ").trim()
      report.check(/\b1 sur 2\b/.test(counterText), "le compteur de la section Tâches dit « 1 sur 2 »", counterText)
      await openMission()
      const ring = workstreamRow().getByRole("img", { name: "Tâches : 1 sur 2" })
      report.check((await ring.count()) === 1, "l'anneau de la colonne Tâches porte « Tâches : 1 sur 2 »", await workstreamRow().getByRole("img").evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label")).join(", ")))
    }],
    ["epics", async (report) => {
      await openDetail()
      await createEpic(names.epicA)
      await epicButton(names.epicA).waitFor()
      const focused = await screens.eventually(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Nouvelle tâche"))
      await page.keyboard.type(names.epicTask)
      await page.keyboard.press("Enter")
      await epicSection(names.epicA).getByRole("checkbox", { name: names.epicTask }).waitFor()
      report.check(focused && epicOfTask(names.epicTask) === names.epicA, "un epic se crée par son nom et s'ouvre sur l'ajout de sa première tâche, sans clic", `${names.epicTask} dans « ${epicOfTask(names.epicTask)} »`)
      await createEpic(names.epicA)
      await detail().getByText("Un epic de ce chantier porte déjà ce nom").waitFor()
      report.check(epicNames() === names.epicA, "un nom déjà pris est refusé sous le champ", epicNames())
      const field = detail().getByRole("textbox", { name: "Nom de l'epic" })
      await field.fill(names.epicB)
      await field.press("Enter")
      await epicButton(names.epicB).waitFor()
      const titles = await detail().locator('[data-slot="collapsible-trigger"]').allTextContents()
      report.check(titles.join("|") === `${names.epicB}|${names.epicA}|Sans epic`, "l'epic le plus récent est en tête, « Sans epic » en dernier", titles.join(" | "))
      const task = detail().locator("li").filter({ hasText: names.taskB })
      await task.hover()
      await task.getByRole("button", { name: `Modifier ${names.taskB}` }).click()
      await screens.choose(detail(), "Epic", names.epicB)
      await detail().getByRole("button", { name: "Enregistrer", exact: true }).click()
      await screens.toasts().filter({ hasText: "Tâche mise à jour" }).first().waitFor()
      await epicSection(names.epicB).getByRole("checkbox", { name: names.taskB }).waitFor()
      report.check(epicOfTask(names.taskB) === names.epicB, "« Modifier » range une tâche dans un epic, avec sa confirmation", `${names.taskB} dans « ${epicOfTask(names.taskB)} »`)
      await epicButton(names.epicA).hover()
      await detail().getByRole("button", { name: `Supprimer l'epic ${names.epicA}` }).click()
      await page.getByRole("button", { name: "Supprimer", exact: true }).click()
      await epicButton(names.epicA).waitFor({ state: "detached" })
      await epicSection("Sans epic").getByRole("checkbox", { name: names.epicTask }).waitFor()
      report.check(epicNames() === names.epicB && epicOfTask(names.epicTask) === "", "un epic supprimé laisse ses tâches dans « Sans epic »", `epics : ${epicNames()}`)
    }],
    ["chantier lié", async (report) => {
      await openMission()
      await workstreamRow().getByRole("button", { name: `Modifier ${names.workstream}` }).click()
      const form = page.locator('[role="dialog"][data-state="open"]').filter({ has: page.getByRole("heading", { name: `Modifier ${names.workstream}` }) })
      await screens.choose(form, "Chantiers liés", names.linked)
      await form.getByRole("heading").first().click()
      await screens.save(form)
      await screens.toasts().filter({ hasText: "Chantier mis à jour" }).first().waitFor()
      const links = one(`select count(*) from freelance."WorkstreamLink" where '${state.id}' in ("aId", "bId")`)
      await openDetail()
      await detail().getByRole("button", { name: names.linked }).click()
      const opened = page.locator('[role="dialog"][data-state="open"]').getByRole("heading", { name: names.linked })
      await opened.waitFor()
      report.check(links === "1", "le chantier lié depuis le formulaire s'ouvre par son badge", `${links} lien(s)`)
    }],
    ["point ouvert", async (report) => {
      await openDetail()
      await addItem("Nouveau point", names.openPoint)
      await detail().locator("li").filter({ hasText: names.openPoint }).waitFor()
      // Rechargement : la pastille de la table lit la base, pas l'état du détail
      await openMission()
      const before = await rowText()
      report.check(/1\s*point ouvert/.test(before), "la table montre la pastille d'un point ouvert", before.slice(0, 160))
      await openDetail()
      const point = detail().locator("li").filter({ hasText: names.openPoint })
      await point.getByRole("checkbox").click()
      await screens.eventually(() => one(`select count(*) from freelance."WorkstreamOpenPoint" where "workstreamId" = '${state.id}' and "resolvedOn" is not null`) === "1")
      await point.hover()
      await point.getByRole("button", { name: /^Modifier / }).click()
      await detail().getByRole("textbox", { name: "Résolution" }).fill(names.resolution)
      await detail().getByRole("button", { name: "Enregistrer", exact: true }).click()
      await screens.toasts().filter({ hasText: "Point mis à jour" }).first().waitFor()
      await detail().getByText(names.resolution).waitFor()
      const checked = await point.getByRole("checkbox").isChecked()
      const saved = one(`select resolution from freelance."WorkstreamOpenPoint" where "workstreamId" = '${state.id}' and "resolvedOn" is not null`)
      report.check(
        checked && saved === names.resolution,
        "le point coché est résolu, barré dans la liste, sa résolution saisie par « Modifier »",
        saved,
      )
      await openMission()
      const after = await rowText()
      report.check(!/point/.test(after), "la pastille des points ouverts a disparu de la table", after.slice(0, 160))
    }],
    ["suppression", async (report) => {
      await openMission()
      await deleteWorkstream()
      await workstreamRow().waitFor({ state: "detached" })
      await showBoard()
      const onBoard = await page.locator("[data-slot=kanban-item]", { hasText: names.workstream }).count()
      report.check(onBoard === 0, "le chantier disparaît de la table et du board", `${onBoard} carte(s)`)
      const orphans = one(`select (select count(*) from freelance."WorkstreamEpic" where "workstreamId" = '${state.id}') + (select count(*) from freelance."WorkstreamTask" where "workstreamId" = '${state.id}')`)
      report.check(workstreamCount() === 0 && orphans === "0", "le chantier part de la base avec ses epics et ses tâches", `${workstreamCount()} chantier(s), ${orphans} élément(s)`)
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    // Chantiers et phases d'abord : l'opportunité en restreint la suppression
    sql(`
      delete from freelance."Workstream" where "opportunityId" = '${ids.opportunity}';
      delete from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}';
    `)
    const purged = purgeCrmLeftovers(prefix)
    const left = purged.left + workstreamCount() + Number(one(`select count(*) from freelance."MissionPhase" where "opportunityId" = '${ids.opportunity}'`))
    report.check(left === 0, "aucune ligne du passage ne reste en base", `${purged.removed} retirée(s) en fin de passage`)
    const failure = await closeAdmin(session)
    report.check(failure === null, "déconnexion de la session admin", failure ?? "")
  },
)
