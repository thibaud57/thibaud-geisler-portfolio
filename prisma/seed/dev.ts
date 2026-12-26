import type { Prisma } from "@/generated/prisma/client"
import { DEV_PROJECT_DETAILS_TEMPLATE } from "@/lib/dev/details-template"

import type { SeedDates } from "./dates"
import { id, type WithId } from "./ids"

const DEV_PROJECTS: readonly WithId<Prisma.DevProjectUncheckedCreateInput>[] = [
  {
    id: id(1101),
    name: "Veille musicale",
    description: "CLI de veille sur les sorties des labels suivis.",
    status: "ACTIF",
    repo: "acme/veille-musicale",
    details:
      "# 🛠️ Technique\n\nCLI Node.js et base PostgreSQL.\n\n# 💬 Ressenti\n\nPérimètre tenu petit.\n\n# 🎙️ Pitch\n\nLes sorties de la semaine en une commande.\n",
  },
  {
    id: id(1102),
    name: "Assistant de facturation",
    description: "Préparation des factures à partir des temps saisis.",
    status: "CONCEPTION",
    details: DEV_PROJECT_DETAILS_TEMPLATE,
  },
  {
    id: id(1103),
    name: "Agent de veille",
    description: "Résumé quotidien des sources suivies par Acme.",
    status: "ACTIF",
    repo: "acme/agent-veille",
    siteUrl: "https://veille.example.com",
    details: DEV_PROJECT_DETAILS_TEMPLATE,
  },
]

const DEV_PROJECT_LINKS: readonly Prisma.DevProjectPublicProjectUncheckedCreateInput[] = [
  { projectId: id(303), devProjectId: id(1101) },
]

const pullRequests = ({
  at,
  day,
}: SeedDates): readonly WithId<Prisma.DevPullRequestUncheckedCreateInput>[] => [
  {
    id: id(1321),
    projectId: id(1101),
    repo: "acme/veille-musicale",
    number: 148,
    url: "https://github.com/acme/veille-musicale/pull/148",
    branch: "fix/corriger-la-lecture-d-une-date-de-sortie-absente",
    state: "OPEN",
    eventAt: at(day(-1), 16),
  },
  {
    id: id(1322),
    projectId: id(1103),
    repo: "acme/agent-veille",
    number: 191,
    url: "https://github.com/acme/agent-veille/pull/191",
    branch: "docs/specs-alertes",
    state: "OPEN",
    eventAt: at(day(-3), 12),
  },
]

const DEV_CARDS: readonly WithId<Prisma.DevCardUncheckedCreateInput>[] = [
  {
    id: id(1201),
    projectId: id(1101),
    title: "Alerter sur les sorties d'un label",
    type: "FEATURE",
    priority: "HAUTE",
    status: "EN_COURS",
    subproject: "alertes/01-schema",
    origin: "CLAUDE_CODE",
  },
  {
    id: id(1202),
    projectId: id(1101),
    title: "Corriger la lecture d'une date de sortie absente",
    type: "BUG",
    priority: "HAUTE",
    status: "EN_REVUE",
    sentryIssue: "ACME-WEB-16",
    pullRequestId: id(1321),
    origin: "ADMIN",
  },
  {
    id: id(1203),
    projectId: id(1101),
    title: "Documenter la configuration des labels",
    type: "DOCS",
    priority: "BASSE",
    status: "FAIT",
    origin: "ADMIN",
  },
  {
    id: id(1204),
    projectId: id(1102),
    title: "Importer les temps saisis",
    type: "FEATURE",
    priority: "MOYENNE",
    status: "PRET",
    origin: "ADMIN",
    notes: "Repartir d'un export CSV avant toute synchronisation.",
  },
  {
    id: id(1205),
    projectId: id(1102),
    title: "Isoler le calcul des montants",
    type: "DETTE",
    priority: "BASSE",
    status: "BACKLOG",
    origin: "ADMIN",
  },
  {
    id: id(1206),
    projectId: id(1101),
    title: "Flux lu sans délai d'expiration",
    type: "AUDIT",
    priority: "HAUTE",
    status: "BACKLOG",
    origin: "AUDIT",
    notes: "Un flux qui ne répond pas bloque la collecte.\n\nsrc/feed.ts:42",
  },
  // Les deux cartes posées par la session de découpage terminée.
  {
    id: id(1207),
    projectId: id(1103),
    title: "Schéma des alertes",
    type: "FEATURE",
    priority: "MOYENNE",
    status: "BACKLOG",
    subproject: "alertes/01-schema",
    origin: "ADMIN",
    notes: "Enregistrer les alertes à envoyer par canal.",
    specSessionId: id(2701),
  },
  {
    id: id(1208),
    projectId: id(1103),
    title: "Écran des alertes",
    type: "FEATURE",
    priority: "MOYENNE",
    status: "BACKLOG",
    subproject: "alertes/02-ecran",
    origin: "ADMIN",
    notes: "Lister les alertes envoyées.\n\nDépend de : 01",
    specSessionId: id(2701),
  },
]

// `findingsReadAt` posé : sans lui l'app relirait les constats chez agent-os, qui ne connaît pas ce run.
function audits({ at, day }: SeedDates): readonly WithId<Prisma.DevAuditUncheckedCreateInput>[] {
  const finished = (startedAt: Date, minutes: number) => {
    const finishedAt = new Date(startedAt.getTime() + minutes * 60_000)
    return { runCreatedAt: startedAt, startedAt, finishedAt, findingsReadAt: finishedAt }
  }
  return [
    {
      id: id(2601),
      projectId: id(1101),
      runId: id(2611),
      status: "DONE",
      ...finished(at(day(-2), 11), 12),
    },
    {
      id: id(2602),
      projectId: id(1103),
      runId: id(2613),
      site: "https://veille.example.com",
      status: "DONE",
      ...finished(at(day(-1), 10), 9),
    },
  ]
}

// Le run d'un audit supprimé : la lecture des runs ne le recrée pas.
const DEV_IGNORED_RUNS: readonly Prisma.DevIgnoredRunCreateManyInput[] = [{ runId: id(2612) }]

const DEV_FINDINGS: readonly WithId<Prisma.DevFindingUncheckedCreateInput>[] = [
  {
    id: id(2621),
    auditId: id(2601),
    position: 0,
    severity: "CRITIQUE",
    category: "SECURITY",
    title: "Jeton d'accès écrit dans les logs",
    detail: "L'en-tête d'autorisation part dans les logs à chaque requête en échec.",
    path: "src/http.ts",
    line: 18,
  },
  {
    id: id(2622),
    auditId: id(2601),
    position: 1,
    severity: "HAUTE",
    category: "QUALITY",
    title: "Flux lu sans délai d'expiration",
    detail: "Un flux qui ne répond pas bloque la collecte.",
    path: "src/feed.ts",
    line: 42,
    cardId: id(1206),
  },
  {
    id: id(2623),
    auditId: id(2601),
    position: 2,
    severity: "MOYENNE",
    category: "DEPENDENCY",
    title: "Dépendances en retard d'une version majeure",
    detail: "Le client HTTP a une version majeure de retard.",
    path: "package.json",
  },
  {
    id: id(2624),
    auditId: id(2601),
    position: 3,
    severity: "MOYENNE",
    category: "TESTS",
    title: "Lecture d'un flux vide sans test",
    detail: "Aucun test ne couvre un flux sans entrée.",
    path: "src/feed.ts",
    state: "ACCEPTE",
  },
  {
    id: id(2625),
    auditId: id(2601),
    position: 4,
    severity: "BASSE",
    category: "DOCS",
    title: "Variables d'environnement non documentées",
    detail: "Le README ne liste pas les variables attendues au démarrage.",
  },
  {
    id: id(2626),
    auditId: id(2602),
    position: 0,
    severity: "HAUTE",
    category: "PERFORMANCE",
    title: "Contenu principal affiché en plus de 4 secondes",
    detail: "La mesure mobile de la page d'accueil dépasse le seuil du LCP.",
    page: "/",
  },
  {
    id: id(2627),
    auditId: id(2602),
    position: 1,
    severity: "MOYENNE",
    category: "ACCESSIBILITY",
    title: "Image sans texte alternatif",
    detail: "Le visuel principal n'a pas d'attribut alt.",
    page: "/fr/services",
    path: "src/app/services/page.tsx",
  },
  {
    id: id(2628),
    auditId: id(2602),
    position: 2,
    severity: "BASSE",
    category: "SEO",
    title: "Description absente de la page de contact",
    detail: "La page n'a pas de balise meta description.",
    page: "/fr/contact",
  },
]

// Des runs terminés seulement : agent-os ne connaîtrait pas un run actif.
const cardRuns = ({
  at,
  day,
}: SeedDates): readonly WithId<Prisma.DevCardRunUncheckedCreateInput>[] => [
  {
    id: id(1301),
    runId: id(1311),
    cardId: id(1201),
    type: "IMPLEMENTATION",
    branch: "feat/alertes",
    status: "DONE",
    runCreatedAt: at(day(-2), 9),
    runUpdatedAt: at(day(-2), 11),
  },
  {
    id: id(1302),
    runId: id(1312),
    cardId: id(1202),
    type: "CORRECTION",
    branch: "fix/corriger-la-lecture-d-une-date-de-sortie-absente",
    status: "DONE",
    runCreatedAt: at(day(-1), 15),
    runUpdatedAt: at(day(-1), 16),
  },
]

function specSessions({
  at,
  day,
}: SeedDates): readonly WithId<Prisma.DevSpecSessionUncheckedCreateInput>[] {
  // Terminées ou abandonnées seulement : agent-os ne connaîtrait pas un run à reprendre.
  const ranAt = (date: Date) => ({ runCreatedAt: date, runUpdatedAt: date })
  return [
    {
      id: id(2701),
      projectId: id(1103),
      type: "DECOUPAGE",
      feature: "Alertes",
      newFeature: false,
      instructions: "Découper les alertes par canal.",
      sourceNames: ["cadrage-alertes.pdf"],
      runId: id(2711),
      status: "DONE",
      pullRequestId: id(1322),
      ...ranAt(at(day(-3), 10)),
    },
    {
      id: id(2702),
      projectId: id(1103),
      type: "SPEC_RAPIDE",
      feature: "Alertes",
      newFeature: false,
      title: "Alerte envoyée deux fois",
      slug: "alerte-envoyee-deux-fois",
      instructions: "Une même alerte part deux fois.",
      runId: id(2712),
      status: "FAILED",
      failureReason: "quick_spec_incomplete",
      abandonedAt: at(day(-2), 15),
      ...ranAt(at(day(-2), 14)),
    },
  ]
}

export async function seedDevTracking(
  prisma: Prisma.TransactionClient,
  dates: SeedDates,
): Promise<void> {
  const sessions = specSessions(dates)
  await prisma.devProject.createMany({ data: [...DEV_PROJECTS] })
  await prisma.devProjectPublicProject.createMany({ data: [...DEV_PROJECT_LINKS] })
  await prisma.devPullRequest.createMany({ data: [...pullRequests(dates)] })
  await prisma.devSpecSession.createMany({ data: [...sessions] })
  await prisma.devSpecTurn.createMany({
    data: sessions.map(({ id: sessionId, runId, runCreatedAt, abandonedAt }) => ({
      sessionId,
      runId,
      runCreatedAt,
      abandonedAt,
    })),
  })
  await prisma.devCard.createMany({ data: [...DEV_CARDS] })
  await prisma.devCardRun.createMany({ data: [...cardRuns(dates)] })
  await prisma.devAudit.createMany({ data: [...audits(dates)] })
  await prisma.devFinding.createMany({ data: [...DEV_FINDINGS] })
  await prisma.devIgnoredRun.createMany({ data: [...DEV_IGNORED_RUNS] })
}
