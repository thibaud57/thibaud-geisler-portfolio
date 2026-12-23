// Parcours d'une pull request d'un dépôt suivi, par des événements signés : l'ouverture marque les cartes commencées de la
// feature, la fermeture se lit sur la fiche, le merge les passe en Fait. Signature fausse et dépôt inconnu n'écrivent rien.
// Projet et cartes semés en SQL, tout porte le préfixe du passage.

import { cleanupStage, closeAdmin, one, openAdmin, play, purgeDevProject, runPrefix, sampleErrors, seedDevProject, sql } from "./_common.mjs"
import { sendPullRequestEvent } from "./_github-event.mjs"

const prefix = runPrefix()
const repo = `acme/${prefix}-agent-veille`
const projectId = `${prefix}-projet`
const names = {
  project: `${prefix} Agent de veille`,
  started: `${prefix} Schéma des alertes`,
  reviewed: `${prefix} Envoi des alertes`,
  waiting: `${prefix} Résumé des alertes`,
}
const BOARD = "/admin/dev/kanban/board"
const JOURNAL = "/admin/dev/kanban"

const session = await openAdmin({ timeout: 60_000 })
const { errors, screens } = session

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000)
const event = (overrides) => sendPullRequestEvent({ repo, branch: "feat/alertes", number: 148, ...overrides })
const { boardCard } = screens
const pullRequests = () => one(`select count(*) from dev_tracking."DevPullRequest" where "projectId" = '${projectId}'`)
const cards = () =>
  one(`select string_agg(c.status || coalesce('#' || p.number || p.state, ''), ' ' order by c.subproject)
    from dev_tracking."DevCard" c left join dev_tracking."DevPullRequest" p on p.id = c."pullRequestId" where c."projectId" = '${projectId}'`)

await play(
  "pull-request-dev",
  [
    ["préparation", async (report) => {
      const card = (key, title, status) =>
        `('${prefix}-${key}', '${projectId}', '${title}', 'FEATURE', 'MOYENNE', '${status}', 'ADMIN', 'alertes/${key}', now())`
      seedDevProject({ id: projectId, name: names.project, repo })
      sql(`
        insert into dev_tracking."DevCard" (id, "projectId", title, type, priority, status, origin, subproject, "updatedAt")
          values ${card("01-schema", names.started, "EN_COURS")}, ${card("02-envoi", names.reviewed, "EN_REVUE")},
            ${card("03-resume", names.waiting, "BACKLOG")};
      `)
      report.check(cards() === "EN_COURS EN_REVUE BACKLOG", "projet et trois cartes de la feature semés", cards())
    }],
    ["refus", async (report) => {
      const forged = await event({ secret: "une-autre-valeur-que-celle-de-l-app" })
      report.check(forged === 401 && pullRequests() === "0", "signature fausse : 401, rien d'écrit", String(forged))
      const unknown = await event({ repo: `acme/${prefix}-inconnu` })
      const fork = await event({ headRepo: `globex/${prefix}-agent-veille` })
      report.check(unknown === 204 && fork === 204 && pullRequests() === "0", "dépôt sans projet et fork : 204, rien d'écrit", `${unknown} ${fork}`)
    }],
    ["ouverture", async (report) => {
      const status = await event({ repo: repo.toUpperCase(), at: minutesAgo(30) })
      const saved = cards()
      report.check(status === 204 && saved === "EN_REVUE#148OPEN EN_REVUE#148OPEN BACKLOG", "les cartes commencées prennent la pull request et passent en revue", `${status} ${saved}`)
      await screens.openForm(BOARD)
      await boardCard(names.started, "EN_REVUE").waitFor()
      const waiting = await boardCard(names.waiting, "BACKLOG").count()
      report.check(waiting === 1, "le board montre la carte commencée en revue, l'autre toujours en Backlog")
    }],
    ["fermeture sans merge", async (report) => {
      await event({ action: "closed", at: minutesAgo(20) })
      const saved = cards()
      report.check(saved === "EN_REVUE#148CLOSED EN_REVUE#148CLOSED BACKLOG", "les cartes restent en revue", saved)
      await screens.openForm(BOARD)
      await boardCard(names.started, "EN_REVUE").click()
      const href = await screens.titledDialog(names.started).getByRole("link", { name: "PR #148 · fermée" }).getAttribute("href")
      report.check(href?.endsWith("/pull/148"), "la fiche montre « PR #148 · fermée »", href ?? "")
    }],
    ["réouverture puis merge", async (report) => {
      await event({ action: "reopened", at: minutesAgo(15) })
      const status = await event({ action: "closed", merged: true, at: minutesAgo(10) })
      const saved = cards()
      report.check(status === 204 && saved === "FAIT#148MERGED FAIT#148MERGED BACKLOG", "le merge passe les deux cartes en Fait", saved)
      await event({ at: minutesAgo(30) })
      report.check(cards() === saved, "l'ouverture reçue après le merge ne change rien", cards())
      await screens.openList(JOURNAL)
      await screens.search(prefix)
      const links = await screens.rows().getByRole("link", { name: "#148", exact: true }).count()
      report.check(links === 2, "le journal porte le lien « #148 » des deux cartes", `${links} lien(s)`)
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    const stage = cleanupStage(report)
    await stage("données", () => {
      const left = purgeDevProject(projectId)
      report.check(left === "0 0" && pullRequests() === "0", "nettoyage : ni carte, ni projet, ni pull request restant", left)
    })
    await stage("déconnexion", async () => {
      const failure = await closeAdmin(session)
      report.check(failure === null, "déconnexion de la session admin", failure ?? "")
    })
  },
)
