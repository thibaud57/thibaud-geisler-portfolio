// Données de dev fictives pour une base neuve (worker de pilotage, poste après db-reset). Identifiants fixes :
// un second passage se reconnaît et ne fait rien. Les dates relatives (entretien à venir, mission en cours) suivent le jour du passage.
import { env } from "@/env"
import type { Prisma } from "@/generated/prisma/client"
import { purchaseFileKey } from "@/lib/asset-keys"
import { dateColumnIsoDay, DAY_MS, zonedToday } from "@/lib/date-time"
import { prisma } from "@/lib/prisma"

const id = (n: number): string => `019b2c00-0000-7000-8000-${String(n).padStart(12, "0")}`
const daysFromNow = (days: number): Date => new Date(Date.now() + days * DAY_MS)

const TODAY = zonedToday(new Date())
const dayFromToday = (days: number): Date => new Date(TODAY.getTime() + days * DAY_MS)
const monthStart = (months: number): Date =>
  new Date(Date.UTC(TODAY.getUTCFullYear(), TODAY.getUTCMonth() + months, 1))
const monthEnd = (months: number): Date =>
  new Date(Date.UTC(TODAY.getUTCFullYear(), TODAY.getUTCMonth() + months + 1, 0))

// Les identifiants sont optionnels dans les entrées Prisma : fixés ici, ils relient les lignes entre elles
type WithId<T> = T & { id: string }

const ADMIN_USER_ID = "seed-admin"
// Premier tag du seed : sa présence dit qu'un passage a déjà eu lieu
const SEED_MARKER_TAG_ID = id(101)
// Slug que lisent les pages légales (src/server/queries/legal.ts)
const PUBLISHER_SLUG = "thibaud"
const PUBLISHER_ENTITY_ID = id(12)
const PUBLISHER_ID = id(13)

const TAGS: readonly WithId<Prisma.TagUncheckedCreateInput>[] = [
  {
    id: id(101),
    slug: "nextjs",
    nameFr: "Next.js",
    nameEn: "Next.js",
    kind: "FRAMEWORK",
    icon: "simple-icons:nextdotjs",
    displayOrder: 1,
  },
  {
    id: id(102),
    slug: "angular",
    nameFr: "Angular",
    nameEn: "Angular",
    kind: "FRAMEWORK",
    icon: "simple-icons:angular",
    displayOrder: 2,
  },
  {
    id: id(103),
    slug: "fastapi",
    nameFr: "FastAPI",
    nameEn: "FastAPI",
    kind: "FRAMEWORK",
    icon: "simple-icons:fastapi",
    displayOrder: 3,
  },
  {
    id: id(104),
    slug: "nodejs",
    nameFr: "Node.js",
    nameEn: "Node.js",
    kind: "LANGUAGE",
    icon: "simple-icons:nodedotjs",
    displayOrder: 1,
  },
  {
    id: id(105),
    slug: "postgresql",
    nameFr: "PostgreSQL",
    nameEn: "PostgreSQL",
    kind: "DATABASE",
    icon: "simple-icons:postgresql",
    displayOrder: 1,
  },
  {
    id: id(106),
    slug: "docker",
    nameFr: "Docker",
    nameEn: "Docker",
    kind: "INFRA",
    icon: "simple-icons:docker",
    displayOrder: 1,
  },
  {
    id: id(107),
    slug: "agents-ia",
    nameFr: "Agents IA",
    nameEn: "AI agents",
    kind: "AI",
    icon: "simple-icons:claude",
    displayOrder: 1,
  },
  {
    id: id(108),
    slug: "architecture-logicielle",
    nameFr: "Architecture logicielle",
    nameEn: "Software architecture",
    kind: "EXPERTISE",
    icon: null,
    displayOrder: 1,
  },
]

const COMPANIES: readonly WithId<Prisma.CompanyUncheckedCreateInput>[] = [
  {
    id: id(201),
    slug: "acme-corp",
    name: "Acme Corp",
    websiteUrl: "https://acme.example",
    sectors: ["ASSURANCE"],
    size: "ETI",
    types: ["CLIENT_FINAL"],
    zones: ["GRAND_EST"],
    notes: "Client historique, équipe produit de 12 personnes.",
  },
  {
    id: id(202),
    slug: "globex-conseil",
    name: "Globex Conseil",
    websiteUrl: "https://globex.example",
    sectors: ["ESN_CONSEIL"],
    size: "PME",
    types: ["ESN_RECRUTEMENT"],
    zones: ["LUXEMBOURG", "GRAND_EST"],
  },
  {
    id: id(203),
    slug: "initech",
    name: "Initech",
    websiteUrl: "https://initech.example",
    sectors: ["SAAS"],
    size: "PME",
    types: ["CLIENT_FINAL"],
    zones: ["PARIS"],
  },
  {
    id: id(204),
    slug: "umbrella-fintech",
    name: "Umbrella Fintech",
    websiteUrl: "https://umbrella.example",
    sectors: ["FINTECH"],
    size: "TPE",
    types: ["CLIENT_FINAL"],
    zones: ["LUXEMBOURG"],
  },
  {
    id: id(205),
    slug: "soylent-sante",
    name: "Soylent Santé",
    websiteUrl: "https://soylent.example",
    sectors: ["HEALTHTECH"],
    size: "PME",
    types: ["CLIENT_FINAL"],
    zones: ["GRAND_EST"],
  },
  // Société du propriétaire : l'export PDF d'un CRA y lit le nom du consultant
  {
    id: id(206),
    slug: "jane-doe",
    name: "Jane Doe",
    types: ["MA_SOCIETE"],
    zones: ["GRAND_EST"],
    legalEntityId: PUBLISHER_ENTITY_ID,
  },
]

const PROJECTS: readonly (WithId<Prisma.ProjectUncheckedCreateInput> & {
  tagIds: readonly string[]
})[] = [
  {
    id: id(301),
    slug: "plateforme-sinistres",
    type: "CLIENT",
    status: "PUBLISHED",
    formats: ["WEB_APP", "API"],
    displayOrder: 1,
    titleFr: "Plateforme de gestion des sinistres",
    titleEn: "Claims management platform",
    descriptionFr: "Refonte du parcours de déclaration et de suivi des sinistres pour un assureur.",
    descriptionEn: "Redesign of the claim filing and tracking journey for an insurer.",
    caseStudyMarkdownFr:
      "## Contexte\n\nUn parcours papier remplacé par une application web.\n\n## Résultat\n\nDélai de traitement divisé par deux.",
    caseStudyMarkdownEn:
      "## Context\n\nA paper journey replaced by a web application.\n\n## Outcome\n\nProcessing time cut in half.",
    startedAt: new Date("2025-03-01"),
    endedAt: new Date("2025-11-30"),
    tagIds: [id(101), id(105), id(106)],
  },
  {
    id: id(302),
    slug: "assistant-commercial-ia",
    type: "CLIENT",
    status: "PUBLISHED",
    formats: ["IA", "API"],
    displayOrder: 2,
    titleFr: "Assistant commercial à base d'agents",
    titleEn: "Agent-based sales assistant",
    descriptionFr:
      "Agents qui qualifient les prospects et préparent les relances d'une équipe commerciale.",
    descriptionEn: "Agents that qualify prospects and draft follow-ups for a sales team.",
    startedAt: new Date("2026-01-15"),
    tagIds: [id(103), id(107)],
  },
  {
    id: id(303),
    slug: "outil-veille-musicale",
    type: "PERSONAL",
    status: "PUBLISHED",
    formats: ["CLI"],
    displayOrder: 3,
    titleFr: "Outil de veille musicale",
    titleEn: "Music watch tool",
    descriptionFr:
      "CLI qui agrège les sorties de labels suivis et prépare une sélection hebdomadaire.",
    descriptionEn: "CLI that gathers releases from followed labels and drafts a weekly selection.",
    githubUrl: "https://github.example/jane-doe/veille-musicale",
    startedAt: new Date("2025-09-01"),
    tagIds: [id(104), id(105)],
  },
  {
    id: id(304),
    slug: "tableau-de-bord-perso",
    type: "PERSONAL",
    status: "PUBLISHED",
    formats: ["WEB_APP"],
    displayOrder: 4,
    titleFr: "Tableau de bord personnel",
    titleEn: "Personal dashboard",
    descriptionFr: "Application Angular qui réunit agenda, tâches et indicateurs du quotidien.",
    descriptionEn: "Angular application bringing calendar, tasks and daily metrics together.",
    demoUrl: "https://dashboard.example",
    startedAt: new Date("2026-04-01"),
    tagIds: [id(102), id(108)],
  },
  {
    id: id(305),
    slug: "projet-brouillon",
    type: "PERSONAL",
    status: "DRAFT",
    formats: ["API"],
    displayOrder: 5,
    titleFr: "Projet en brouillon",
    titleEn: "Draft project",
    descriptionFr: "Brouillon visible seulement dans l'espace admin.",
    descriptionEn: "Draft only visible in the admin area.",
    tagIds: [id(103)],
  },
]

const CLIENT_METAS: readonly WithId<Prisma.ClientMetaUncheckedCreateInput>[] = [
  {
    id: id(311),
    projectId: id(301),
    companyId: id(201),
    teamSize: 6,
    contractStatus: "FREELANCE",
    workMode: "HYBRIDE",
    deliverablesCount: 3,
  },
  {
    id: id(312),
    projectId: id(302),
    companyId: id(203),
    teamSize: 3,
    contractStatus: "FREELANCE",
    workMode: "REMOTE",
    deliverablesCount: 2,
  },
]

const PERSONS: readonly WithId<Prisma.PersonUncheckedCreateInput>[] = [
  {
    id: id(401),
    name: "Jane Doe",
    jobRole: "CTO",
    zone: "GRAND_EST",
    email: "jane.doe@acme.example",
    companyId: id(201),
    metAt: new Date("2025-02-10"),
    notes: "Décideuse technique, préfère les échanges courts.",
  },
  {
    id: id(402),
    name: "John Doe",
    jobRole: "RECRUTEUR",
    zone: "LUXEMBOURG",
    email: "john.doe@globex.example",
    companyId: id(202),
  },
  {
    id: id(403),
    name: "Alex Martin",
    jobRole: "TECH_LEAD",
    zone: "PARIS",
    email: "alex.martin@initech.example",
    companyId: id(203),
  },
  {
    id: id(404),
    name: "Sam Lee",
    jobRole: "CEO",
    zone: "LUXEMBOURG",
    email: "sam.lee@umbrella.example",
    companyId: id(204),
  },
  {
    id: id(405),
    name: "Chris Durand",
    jobRole: "DEVELOPPEUR",
    zone: "GRAND_EST",
    email: "chris.durand@example.com",
    notes: "Ancien collègue, bon relais vers les équipes produit.",
  },
]

const LEADS: readonly Prisma.LeadUncheckedCreateInput[] = [
  {
    personId: id(403),
    origin: "OUTBOUND",
    status: "DISCUSSION",
    interest: "HOT",
    channel: "LINKEDIN",
    score: 8,
    budgetPoints: 3,
    needPoints: 2,
    authorityPoints: 2,
    fitPoints: 1,
  },
  {
    personId: id(404),
    origin: "INBOUND",
    status: "NOUVEAU",
    interest: "WARM",
    channel: "SITE_WEB",
  },
  {
    personId: id(402),
    origin: "INBOUND",
    status: "STAND_BY",
    interest: "COLD",
    channel: "PLATEFORME",
  },
]

const CONTACTS: readonly Prisma.ContactUncheckedCreateInput[] = [
  { personId: id(401), types: ["CLIENT"], status: "ACTIF" },
  { personId: id(405), types: ["COLLEGUE"], status: "A_RECONTACTER" },
  { personId: id(402), types: ["COMMERCIAL"], status: "ACTIF" },
]

const OPPORTUNITIES: readonly WithId<Prisma.OpportunityUncheckedCreateInput>[] = [
  {
    id: id(501),
    title: "Lead dev Angular, refonte du back-office",
    role: "Lead développeur",
    status: "EN_PROCESS",
    dailyRate: 650,
    contract: "FREELANCE",
    workMode: "HYBRIDE",
    daysPerWeek: 5,
    onSiteDays: 2,
    zone: "LUXEMBOURG",
    startMonth: new Date("2027-02-01"),
    durationMonths: 6,
    intermediaryId: id(202),
    clientId: id(204),
    referrerId: id(402),
  },
  {
    id: id(502),
    title: "Agents IA pour la qualification commerciale",
    role: "Architecte IA",
    status: "ACCEPTEE",
    dailyRate: 700,
    contract: "FREELANCE",
    workMode: "REMOTE",
    daysPerWeek: 3,
    zone: "PARIS",
    startMonth: new Date("2026-01-01"),
    durationMonths: 4,
    clientId: id(203),
    referrerId: id(403),
  },
  {
    id: id(503),
    title: "Audit d'architecture d'une plateforme assurance",
    status: "PROPOSEE",
    dailyRate: 680,
    contract: "FREELANCE",
    zone: "GRAND_EST",
    clientId: id(201),
    referrerId: id(401),
  },
  {
    id: id(504),
    title: "Refonte du portail assurés",
    role: "Lead développeur full-stack",
    status: "ACCEPTEE",
    dailyRate: 620,
    contract: "FREELANCE",
    workMode: "HYBRIDE",
    daysPerWeek: 4,
    onSiteDays: 2,
    zone: "GRAND_EST",
    startMonth: monthStart(-2),
    durationMonths: 7,
    intermediaryId: id(202),
    clientId: id(201),
    referrerId: id(402),
  },
  {
    id: id(505),
    title: "Développeur full-stack, plateforme de télésuivi",
    role: "Développeur full-stack",
    status: "ACCEPTEE",
    contract: "CDI",
    workMode: "HYBRIDE",
    daysPerWeek: 5,
    onSiteDays: 3,
    zone: "GRAND_EST",
    startMonth: new Date("2022-09-01"),
    clientId: id(205),
  },
]

const COMPANY_TOOLS: readonly WithId<Prisma.CompanyToolUncheckedCreateInput>[] = [
  { id: id(1201), companyId: id(202), name: "Portail Globex", kind: "PRESENCE", position: 1 },
  { id: id(1202), companyId: id(201), name: "Suivi des temps", kind: "TEMPS", position: 1 },
]

// Sans fichier : le seed n'écrit rien dans les buckets
const CONTRACT_DOCUMENTS: readonly WithId<Prisma.ContractDocumentUncheckedCreateInput>[] = [
  {
    id: id(1301),
    companyId: id(202),
    kind: "CONTRAT_CADRE",
    reference: "CC-GLOBEX-01",
    signedAt: monthEnd(-3),
  },
  {
    id: id(1302),
    companyId: id(202),
    kind: "BON_DE_COMMANDE",
    reference: "BDC-GLOBEX-01",
    signedAt: monthEnd(-3),
  },
  {
    id: id(1303),
    companyId: id(202),
    kind: "BON_DE_COMMANDE",
    reference: "BDC-GLOBEX-02",
    signedAt: monthEnd(-1),
  },
  { id: id(1304), companyId: id(202), kind: "BON_DE_COMMANDE", reference: "BDC-GLOBEX-03" },
  {
    id: id(1305),
    companyId: id(203),
    kind: "CONTRAT",
    reference: "CTR-INITECH-01",
    signedAt: new Date("2025-12-18"),
  },
]

const PHASES: readonly WithId<Prisma.MissionPhaseUncheckedCreateInput>[] = [
  {
    id: id(1401),
    opportunityId: id(502),
    contractorId: id(203),
    documentId: id(1305),
    label: "Cadrage",
    startDate: new Date("2026-01-05"),
    endDate: new Date("2026-02-27"),
    dailyRate: 700,
    soldDays: 20,
  },
  {
    id: id(1402),
    opportunityId: id(502),
    contractorId: id(203),
    documentId: id(1305),
    label: "Réalisation",
    startDate: new Date("2026-03-02"),
    endDate: new Date("2026-04-30"),
    dailyRate: 700,
    soldDays: 25,
  },
  {
    id: id(1403),
    opportunityId: id(504),
    contractorId: id(202),
    documentId: id(1302),
    label: "Socle",
    startDate: monthStart(-2),
    endDate: monthEnd(-1),
    dailyRate: 600,
    soldDays: 32,
  },
  {
    id: id(1404),
    opportunityId: id(504),
    contractorId: id(202),
    documentId: id(1303),
    label: "Espace assuré",
    startDate: monthStart(0),
    endDate: monthEnd(1),
    dailyRate: 620,
    soldDays: 32,
  },
  {
    id: id(1405),
    opportunityId: id(504),
    contractorId: id(202),
    documentId: id(1304),
    label: "Ouverture aux courtiers",
    startDate: monthStart(2),
    endDate: monthEnd(4),
    dailyRate: 620,
    soldDays: 48,
  },
]

const WORKSTREAMS: readonly WithId<Prisma.WorkstreamUncheckedCreateInput>[] = [
  {
    id: id(1501),
    opportunityId: id(504),
    title: "Espace assuré",
    status: "EN_COURS",
    priority: "HAUTE",
    types: ["ARCHITECTURE", "DEVELOPPEMENT"],
    estimatedDays: 18,
    takenOn: dayFromToday(-45),
    details:
      "# 🎯 Contexte\n\nLes assurés suivent leurs dossiers par téléphone : le portail doit leur en donner l'état.\n",
  },
  {
    id: id(1502),
    opportunityId: id(504),
    title: "Reprise des dossiers",
    status: "BACKLOG",
    priority: "MOYENNE",
    types: ["ANALYSE", "INFRA"],
    estimatedDays: 6.5,
    takenOn: dayFromToday(-20),
  },
  {
    id: id(1503),
    opportunityId: id(504),
    title: "Cadrage des parcours",
    status: "FAIT",
    priority: "HAUTE",
    types: ["CADRAGE"],
    estimatedDays: 5,
    takenOn: dayFromToday(-60),
  },
  {
    id: id(1504),
    opportunityId: id(504),
    title: "Montée en compétence de l'équipe",
    status: "EN_PAUSE",
    priority: "BASSE",
    types: ["MENTORAT", "FORMATION"],
    takenOn: dayFromToday(-30),
  },
  {
    id: id(1505),
    opportunityId: id(502),
    title: "Agent de qualification",
    status: "FAIT",
    priority: "HAUTE",
    types: ["ARCHITECTURE", "DEVELOPPEMENT"],
    estimatedDays: 30,
    takenOn: new Date("2026-01-05"),
  },
]

// `aId` avant `bId` (CHECK de la migration)
const WORKSTREAM_LINKS: readonly WithId<Prisma.WorkstreamLinkUncheckedCreateInput>[] = [
  { id: id(1551), aId: id(1501), bId: id(1502) },
]

// La date de création ordonne les epics d'un chantier
const EPICS: readonly WithId<Prisma.WorkstreamEpicUncheckedCreateInput>[] = [
  {
    id: id(1601),
    workstreamId: id(1501),
    name: "Authentification",
    createdAt: dayFromToday(-45),
  },
  {
    id: id(1602),
    workstreamId: id(1501),
    name: "Suivi des dossiers",
    createdAt: dayFromToday(-20),
  },
  {
    id: id(1603),
    workstreamId: id(1505),
    name: "Qualification",
    createdAt: new Date("2026-01-05"),
  },
]

const TASKS: readonly WithId<Prisma.WorkstreamTaskUncheckedCreateInput>[] = [
  {
    id: id(1701),
    workstreamId: id(1501),
    epicId: id(1601),
    label: "Connexion par lien reçu par e-mail",
    doneOn: dayFromToday(-38),
  },
  {
    id: id(1702),
    workstreamId: id(1501),
    epicId: id(1601),
    label: "Double authentification",
    doneOn: dayFromToday(-31),
  },
  {
    id: id(1703),
    workstreamId: id(1501),
    epicId: id(1602),
    label: "Liste des dossiers",
    doneOn: dayFromToday(-8),
  },
  {
    id: id(1704),
    workstreamId: id(1501),
    epicId: id(1602),
    label: "Frise des étapes d'un dossier",
  },
  { id: id(1705), workstreamId: id(1501), epicId: id(1602), label: "Dépôt de pièces" },
  { id: id(1706), workstreamId: id(1501), label: "Relecture d'accessibilité" },
  { id: id(1707), workstreamId: id(1502), label: "Relever les formats de l'ancien outil" },
  { id: id(1708), workstreamId: id(1502), label: "Écrire le script de reprise" },
  {
    id: id(1709),
    workstreamId: id(1503),
    label: "Ateliers avec les gestionnaires",
    doneOn: dayFromToday(-55),
  },
  {
    id: id(1710),
    workstreamId: id(1503),
    label: "Parcours validés",
    doneOn: dayFromToday(-48),
  },
  {
    id: id(1711),
    workstreamId: id(1505),
    epicId: id(1603),
    label: "Grille de qualification",
    doneOn: new Date("2026-02-12"),
  },
  {
    id: id(1712),
    workstreamId: id(1505),
    epicId: id(1603),
    label: "Agent en production",
    doneOn: new Date("2026-04-16"),
  },
]

const OPEN_POINTS: readonly WithId<Prisma.WorkstreamOpenPointUncheckedCreateInput>[] = [
  {
    id: id(1801),
    workstreamId: id(1501),
    text: "Accès à l'environnement de recette",
    openedOn: dayFromToday(-12),
  },
  {
    id: id(1802),
    workstreamId: id(1501),
    text: "Durée de conservation des pièces",
    openedOn: dayFromToday(-35),
    resolvedOn: dayFromToday(-28),
    resolution: "Cinq ans après la clôture du dossier.",
  },
]

const WORKSTREAM_NOTES: readonly WithId<Prisma.WorkstreamNoteUncheckedCreateInput>[] = [
  {
    id: id(1901),
    workstreamId: id(1501),
    date: dayFromToday(-36),
    text: "Authentification montrée à l'équipe produit.",
  },
  {
    id: id(1902),
    workstreamId: id(1501),
    date: dayFromToday(-7),
    text: "Première version de la liste en recette.",
  },
  {
    id: id(1903),
    workstreamId: id(1505),
    date: new Date("2026-03-19"),
    text: "Agent testé sur cent prospects.",
  },
]

// Copie de `ACTIVITY_REPORT_TEMPLATE` : son module importe lucide, qui échoue sous la condition react-server
const reportContent = (
  recap: string,
  performed: string,
  progress: string,
  points: string,
): string =>
  `# 🗓️ Présence\n\nRécap : ${recap}\n\n# 📅 Prestations réalisées\n\n- ${performed}\n\n# 📈 Avancement\n\n${progress}\n\n# 🙋 Points & besoins\n\n- ${points}\n`

const ACTIVITY_REPORTS: readonly (WithId<Prisma.ActivityReportUncheckedCreateInput> & {
  recipientIds: readonly string[]
})[] = [
  {
    id: id(2001),
    opportunityId: id(502),
    phaseId: id(1401),
    month: new Date("2026-01-01"),
    workedDays: 10,
    sentAt: new Date("2026-01-30"),
    content: reportContent(
      "10 jours",
      "Ateliers avec l'équipe commerciale",
      "Besoin cadré.",
      "Aucun",
    ),
    recipientIds: [id(403)],
  },
  {
    id: id(2002),
    opportunityId: id(502),
    phaseId: id(1401),
    month: new Date("2026-02-01"),
    workedDays: 10,
    sentAt: new Date("2026-02-27"),
    content: reportContent("10 jours", "Grille de qualification", "Cadrage terminé.", "Aucun"),
    recipientIds: [id(403)],
  },
  {
    id: id(2003),
    opportunityId: id(502),
    phaseId: id(1402),
    month: new Date("2026-03-01"),
    workedDays: 13,
    sentAt: new Date("2026-03-31"),
    content: reportContent(
      "13 jours",
      "Agent testé sur cent prospects",
      "Réalisation à mi-parcours.",
      "Aucun",
    ),
    recipientIds: [id(403)],
  },
  {
    id: id(2004),
    opportunityId: id(502),
    phaseId: id(1402),
    month: new Date("2026-04-01"),
    workedDays: 12,
    sentAt: new Date("2026-04-30"),
    content: reportContent("12 jours", "Agent en production", "Mission terminée.", "Aucun"),
    recipientIds: [id(403)],
  },
  {
    id: id(2005),
    opportunityId: id(504),
    phaseId: id(1403),
    month: monthStart(-2),
    workedDays: 16.5,
    sentAt: monthEnd(-2),
    content: reportContent(
      "16,5 jours",
      "Cadrage des parcours",
      "Parcours validés.",
      "Durée de conservation des pièces",
    ),
    recipientIds: [id(401), id(402)],
  },
  {
    id: id(2006),
    opportunityId: id(504),
    phaseId: id(1403),
    month: monthStart(-1),
    workedDays: 15,
    content: reportContent(
      "15 jours",
      "Authentification de l'espace assuré",
      "Socle terminé.",
      "Accès à l'environnement de recette",
    ),
    recipientIds: [id(401), id(402)],
  },
]

const JOURNALS: readonly Prisma.EngagementJournalUncheckedCreateInput[] = [
  {
    opportunityId: id(502),
    exitRole: "Architecte IA",
    details:
      "# 👥 Rôle et équipe\n\nSeul sur les agents, avec trois développeurs du client.\n\n# 🛠️ Technique\n\nFastAPI, PostgreSQL et agents outillés.\n\n# 💬 Ressenti\n\nPérimètre clair, décisions rapides.\n\n# 💰 Rémunération\n\n# 🚪 Départ\n\nFin prévue au contrat.\n\n# 🎙️ Pitch\n\nUn agent qui trie les prospects avant l'équipe commerciale.\n",
  },
  {
    opportunityId: id(505),
    exitRole: "Lead développeur",
    endMonth: new Date("2025-06-01"),
    details:
      "# 👥 Rôle et équipe\n\nÉquipe de six personnes, mentorat de deux juniors.\n\n# 🛠️ Technique\n\nAngular, Node.js et Docker.\n\n# 💬 Ressenti\n\n# 💰 Rémunération\n\n# 🚪 Départ\n\nPassage en freelance.\n\n# 🎙️ Pitch\n\nDu suivi papier au télésuivi des patients.\n",
  },
]

const JOURNAL_NOTES: readonly WithId<Prisma.EngagementNoteUncheckedCreateInput>[] = [
  {
    id: id(2101),
    opportunityId: id(502),
    date: new Date("2026-02-20"),
    text: "Cadrage validé en une réunion.",
  },
  {
    id: id(2102),
    opportunityId: id(505),
    date: new Date("2024-03-11"),
    text: "Passage lead sur le module patient.",
  },
]

const INTERVIEWS: readonly (WithId<Prisma.InterviewUncheckedCreateInput> & {
  correspondentIds: readonly string[]
})[] = [
  {
    id: id(601),
    opportunityId: id(501),
    side: "ESN",
    type: "RECRUTEUR_RH",
    format: "VISIO",
    status: "FAIT",
    outcome: "POSITIF",
    decision: "OUI_TRES_INTERESSE",
    score: 4,
    scheduledAt: daysFromNow(-6),
    notes: "Mission confirmée, budget validé.",
    correspondentIds: [id(402)],
  },
  {
    id: id(602),
    opportunityId: id(501),
    side: "CLIENT_FINAL",
    type: "TECHNIQUE",
    format: "PRESENTIEL",
    status: "PLANIFIE",
    scheduledAt: daysFromNow(3),
    correspondentIds: [id(404)],
  },
  {
    id: id(603),
    opportunityId: id(502),
    side: "CLIENT_FINAL",
    type: "NEGOCIATION",
    format: "TELEPHONE",
    status: "FAIT",
    outcome: "POSITIF",
    decision: "OUI_SOUS_CONDITIONS",
    scheduledAt: daysFromNow(-40),
    correspondentIds: [id(403)],
  },
]

const ACTIONS: readonly WithId<Prisma.ProspectingActionUncheckedCreateInput>[] = [
  {
    id: id(701),
    personId: id(403),
    title: "Demande de connexion",
    channel: "CONNEXION_LINKEDIN",
    status: "CONVERTI",
    occurredAt: daysFromNow(-30),
  },
  {
    id: id(702),
    personId: id(403),
    title: "Proposition d'un échange",
    channel: "DM_LINKEDIN",
    status: "REPONDU",
    occurredAt: daysFromNow(-25),
    message: "Bonjour Alex, je travaille sur des agents de qualification commerciale.",
    reply: "Volontiers, la semaine prochaine ?",
    respondedAt: daysFromNow(-24),
  },
  {
    id: id(703),
    personId: id(404),
    title: "Relance après le formulaire du site",
    channel: "EMAIL",
    status: "A_FAIRE",
    occurredAt: daysFromNow(2),
  },
  {
    id: id(704),
    personId: id(405),
    title: "Prendre des nouvelles",
    channel: "CALL",
    status: "FAIT",
    occurredAt: daysFromNow(-10),
  },
]

// Le type suit le rattachement : signaux d'entreprise d'un côté, de personne de l'autre (CHECK de la migration)
const SIGNALS: readonly WithId<Prisma.SignalUncheckedCreateInput>[] = [
  {
    id: id(801),
    companyId: id(204),
    type: "LEVEE",
    occurredOn: new Date("2026-11-01"),
    content: "Levée de fonds de série A annoncée.",
    sourceUrl: "https://news.example/umbrella-serie-a",
  },
  {
    id: id(802),
    companyId: id(201),
    type: "OFFRE_POSTE",
    occurredOn: new Date("2026-12-01"),
    content: "Recherche d'un architecte logiciel en renfort.",
  },
  {
    id: id(803),
    personId: id(403),
    type: "POST",
    occurredOn: new Date("2026-11-20"),
    content: "Retour d'expérience sur la mise en production d'agents.",
  },
]

const WEEKLY_REVIEWS: readonly WithId<Prisma.WeeklyReviewUncheckedCreateInput>[] = [
  {
    id: id(901),
    closingFriday: new Date("2026-11-27"),
    connectionsSent: 12,
    connectionsAccepted: 5,
    messagesSent: 8,
    conversationsEngaged: 3,
    refusalsReceived: 1,
    meetingsBooked: 1,
    interviewsHeld: 0,
    activeLeads: 3,
    status: "MOYENNE",
    motivation: "POSITIVE",
    wins: "Un rendez-vous obtenu.",
    nextWeekPlan: "Relancer les leads chauds.",
  },
  {
    id: id(902),
    closingFriday: new Date("2026-12-04"),
    connectionsSent: 15,
    connectionsAccepted: 7,
    messagesSent: 10,
    conversationsEngaged: 4,
    refusalsReceived: 2,
    meetingsBooked: 2,
    interviewsHeld: 1,
    activeLeads: 3,
    status: "BONNE",
    motivation: "HAUTE",
    wins: "Entretien positif avec une ESN.",
    blockers: "Peu de réponses côté fintech.",
  },
]

const CANDIDATES: readonly WithId<Prisma.SourcingCandidateUncheckedCreateInput>[] = [
  {
    id: id(1001),
    companyName: "Hooli",
    title: "Mission Next.js de 6 mois",
    family: "OFFRE_MISSION",
    signalType: "OFFRE_POSTE",
    occurredOn: new Date("2026-12-08"),
    relevance: "HAUTE",
    zone: "LUXEMBOURG",
    contactName: "Pat Kim",
    contactJobTitle: "Engineering manager",
    matchReason: "Stack Next.js et PostgreSQL, télétravail partiel.",
    sourceUrl: "https://jobs.example/hooli-nextjs",
  },
  {
    id: id(1002),
    companyName: "Vandelay Industries",
    title: "Lancement d'une offre SaaS",
    family: "SIGNAL_ENTREPRISE",
    signalType: "NOUVEAU_PRODUIT",
    occurredOn: new Date("2026-12-05"),
    relevance: "MOYENNE",
    zone: "GRAND_EST",
    matchReason: "Nouveau produit, équipe technique à renforcer.",
    sourceUrl: "https://news.example/vandelay-saas",
  },
  {
    id: id(1003),
    companyName: "Stark Logistics",
    title: "Recrutement d'un CTO",
    family: "SIGNAL_ENTREPRISE",
    signalType: "OFFRE_POSTE",
    occurredOn: new Date("2026-11-28"),
    relevance: "FAIBLE",
    zone: "ALLEMAGNE",
    matchReason: "Poste salarié, hors cible freelance.",
    sourceUrl: "https://jobs.example/stark-cto",
    status: "ECARTE",
  },
]

const ACCOUNTING_RATES: readonly WithId<Prisma.AccountingRateUncheckedCreateInput>[] = [
  {
    id: id(2201),
    publisherId: PUBLISHER_ID,
    validFrom: new Date("2026-01-01"),
    contributionRateBp: 2500,
    withAcre: false,
    taxProvisionRateBp: 1000,
    microCeilingCents: 8_360_000,
  },
]

const invoiceNumber = (issuedOn: Date, rank: number): string =>
  `F${dateColumnIsoDay(issuedOn).slice(0, 7).replace("-", "")}-${rank}`

// Une par CRA envoyé ; le dernier mois reste à facturer.
const INVOICES: readonly WithId<Prisma.InvoiceUncheckedCreateInput>[] = [
  {
    id: id(2301),
    opportunityId: id(502),
    phaseId: id(1401),
    contractorId: id(203),
    month: new Date("2026-01-01"),
    number: "F202601-1",
    issuedOn: new Date("2026-01-31"),
    paidOn: new Date("2026-02-27"),
    unit: "JOUR",
    quantity: 10,
    dailyRate: 700,
    vatRateBp: 2000,
  },
  {
    id: id(2302),
    opportunityId: id(502),
    phaseId: id(1401),
    contractorId: id(203),
    month: new Date("2026-02-01"),
    number: "F202602-2",
    issuedOn: new Date("2026-02-28"),
    paidOn: new Date("2026-03-27"),
    unit: "JOUR",
    quantity: 10,
    dailyRate: 700,
    vatRateBp: 2000,
  },
  {
    id: id(2303),
    opportunityId: id(502),
    phaseId: id(1402),
    contractorId: id(203),
    month: new Date("2026-03-01"),
    number: "F202603-3",
    issuedOn: new Date("2026-03-31"),
    paidOn: new Date("2026-04-29"),
    unit: "JOUR",
    quantity: 13,
    dailyRate: 700,
    vatRateBp: 2000,
  },
  {
    id: id(2304),
    opportunityId: id(502),
    phaseId: id(1402),
    contractorId: id(203),
    month: new Date("2026-04-01"),
    number: "F202604-4",
    issuedOn: new Date("2026-04-30"),
    paidOn: new Date("2026-05-29"),
    unit: "JOUR",
    quantity: 12,
    dailyRate: 700,
    vatRateBp: 2000,
  },
  {
    id: id(2305),
    opportunityId: id(504),
    phaseId: id(1403),
    contractorId: id(202),
    month: monthStart(-2),
    number: invoiceNumber(monthEnd(-2), 5),
    issuedOn: monthEnd(-2),
    unit: "JOUR",
    quantity: 16.5,
    dailyRate: 600,
    vatRateBp: 2000,
  },
]

// Les périodes suivantes se déduisent des factures payées, sans fiche.
const URSSAF_DECLARATIONS: readonly WithId<Prisma.UrssafDeclarationUncheckedCreateInput>[] = [
  {
    id: id(2401),
    month: new Date("2026-02-01"),
    dueOn: new Date("2026-03-31"),
    declaredOn: new Date("2026-03-10"),
    debitedOn: new Date("2026-03-31"),
    declaredRevenueEuros: 7000,
    declaredContributionsEuros: 1750,
  },
  {
    id: id(2402),
    month: new Date("2026-03-01"),
    dueOn: new Date("2026-04-30"),
    declaredOn: new Date("2026-04-10"),
    declaredRevenueEuros: 7000,
    declaredContributionsEuros: 1750,
  },
]

const VAT_DECLARATIONS: readonly WithId<Prisma.VatDeclarationUncheckedCreateInput>[] = [
  {
    id: id(2501),
    kind: "CA3_TRIMESTRIELLE",
    periodStart: new Date("2026-01-01"),
    periodEnd: new Date("2026-03-31"),
    declaredOn: new Date("2026-04-15"),
    debitedOn: new Date("2026-04-24"),
    declaredBaseCents: 1400000,
    declaredCollectedCents: 280000,
    declaredSelfAssessedCents: 0,
    // La TVA de l'achat qui lui est rattaché.
    declaredPurchaseVatCents: 20000,
  },
]

// Le seed n'écrit rien dans R2 : la clé pointe un objet absent, son téléchargement répond 404.
const purchaseFile = (n: number, fileName: string) => ({
  fileKey: purchaseFileKey(id(n), "pdf"),
  fileName,
  size: 24_000,
})

const PURCHASES: readonly WithId<Prisma.PurchaseUncheckedCreateInput>[] = [
  {
    id: id(2601),
    label: "Écran 27 pouces",
    supplier: "Acme Store",
    invoiceNumber: "AS-1001",
    category: "MATERIEL",
    vatKind: "FACTUREE",
    htCents: 100000,
    vatCents: 20000,
    issuedOn: new Date("2026-02-10"),
    paidOn: new Date("2026-02-10"),
    vatDeclarationId: id(2501),
    ...purchaseFile(2601, "acme-store-as-1001.pdf"),
  },
  {
    id: id(2602),
    label: "Hébergement applicatif",
    supplier: "Acme Cloud",
    invoiceNumber: "AC-2044",
    category: "LOGICIEL",
    vatKind: "AUTOLIQUIDEE",
    htCents: 4000,
    issuedOn: new Date("2026-04-05"),
    paidOn: new Date("2026-04-05"),
    ...purchaseFile(2602, "acme-cloud-ac-2044.pdf"),
  },
  {
    id: id(2603),
    label: "Plein de gazole",
    supplier: "Initech Stations",
    invoiceNumber: "IS-318",
    category: "CARBURANT",
    vatKind: "FACTUREE",
    htCents: 7500,
    vatCents: 1500,
    issuedOn: new Date("2026-05-12"),
    paidOn: new Date("2026-05-12"),
    ...purchaseFile(2603, "initech-stations-is-318.pdf"),
  },
  // Sans facture : sa TVA reste en attente.
  {
    id: id(2604),
    label: "Forfait mobile",
    supplier: "Umbrella Telecom",
    invoiceNumber: "UT-0526",
    category: "TELECOM",
    vatKind: "FACTUREE",
    htCents: 3000,
    vatCents: 600,
    professionalShare: 70,
    issuedOn: new Date("2026-05-20"),
    paidOn: new Date("2026-05-28"),
  },
  {
    id: id(2605),
    label: "Coffrets de fin de mission",
    supplier: "Acme Store",
    invoiceNumber: "AS-1187",
    category: "CADEAU",
    vatKind: "FACTUREE",
    htCents: 18000,
    vatCents: 3600,
    issuedOn: new Date("2026-06-18"),
    paidOn: new Date("2026-06-18"),
    ...purchaseFile(2605, "acme-store-as-1187.pdf"),
  },
  {
    id: id(2606),
    label: "Responsabilité civile professionnelle",
    supplier: "Globex Assurances",
    invoiceNumber: "GA-077",
    category: "ASSURANCE",
    vatKind: "SANS_TVA",
    htCents: 24000,
    issuedOn: new Date("2026-01-15"),
    paidOn: new Date("2026-01-15"),
    ...purchaseFile(2606, "globex-assurances-ga-077.pdf"),
  },
  // Daté du mois en cours : une date plus ancienne finirait hors des « Achats ponctuels » de l'année.
  {
    id: id(2607),
    label: "Clavier mécanique",
    supplier: "Acme Store",
    invoiceNumber: "AS-1302",
    category: "MATERIEL",
    vatKind: "FACTUREE",
    htCents: 8000,
    vatCents: 1600,
    issuedOn: monthStart(0),
    paidOn: monthStart(0),
    ...purchaseFile(2607, "acme-store-as-1302.pdf"),
  },
]

const SUPPLIERS: readonly WithId<Prisma.CompanyUncheckedCreateInput>[] = [
  {
    id: id(207),
    slug: "acme-cloud",
    name: "Acme Cloud",
    websiteUrl: "https://cloud.acme.example",
    types: ["FOURNISSEUR"],
    zones: ["FRANCE"],
  },
  {
    id: id(208),
    slug: "globex-mutuelle",
    name: "Globex Mutuelle",
    types: ["FOURNISSEUR"],
    zones: ["FRANCE"],
  },
  {
    id: id(209),
    slug: "initech-energie",
    name: "Initech Énergie",
    types: ["FOURNISSEUR"],
    zones: ["GRAND_EST"],
  },
]

const HOSTING_EXPENSE_ID = id(2710)

const EXPENSES: readonly WithId<Prisma.ExpenseUncheckedCreateInput>[] = [
  {
    id: id(2701),
    name: "Loyer",
    usage: "PERSO",
    category: "LOGEMENT",
    frequency: "MENSUEL",
    amountCents: 80000,
    firstChargeOn: new Date("2026-01-05"),
  },
  {
    id: id(2702),
    name: "Électricité",
    companyId: id(209),
    usage: "PERSO",
    category: "LOGEMENT",
    frequency: "MENSUEL",
    amountCents: 7000,
    firstChargeOn: new Date("2026-01-10"),
  },
  {
    id: id(2703),
    name: "Complémentaire santé",
    companyId: id(208),
    usage: "PERSO",
    category: "SANTE",
    frequency: "MENSUEL",
    amountCents: 4500,
    firstChargeOn: new Date("2026-01-03"),
  },
  {
    id: id(2704),
    name: "Courses",
    usage: "PERSO",
    category: "ALIMENTATION",
    frequency: "HEBDOMADAIRE",
    amountCents: 9000,
    firstChargeOn: new Date("2026-01-03"),
  },
  {
    id: id(2705),
    name: "Charges de copropriété",
    usage: "PERSO",
    category: "LOGEMENT",
    frequency: "TRIMESTRIEL",
    amountCents: 24000,
    firstChargeOn: new Date("2026-01-31"),
  },
  {
    id: id(2706),
    name: "Assurance habitation",
    companyId: id(208),
    usage: "PERSO",
    category: "ASSURANCE",
    frequency: "ANNUEL",
    amountCents: 18000,
    firstChargeOn: new Date("2026-09-15"),
  },
  // Sans premier prélèvement : aucun prochain prélèvement à calculer.
  {
    id: id(2707),
    name: "Taxe foncière",
    usage: "PERSO",
    category: "IMPOT",
    frequency: "ANNUEL",
    amountCents: 90000,
  },
  {
    id: id(2708),
    name: "Salle de sport",
    usage: "PERSO",
    category: "LOISIRS",
    frequency: "MENSUEL",
    amountCents: 3000,
    firstChargeOn: new Date("2026-01-08"),
    endsOn: new Date("2026-06-30"),
  },
  {
    id: id(2709),
    name: "Assurance véhicule",
    companyId: id(208),
    usage: "PERSO",
    category: "TRANSPORT",
    frequency: "SEMESTRIEL",
    amountCents: 21000,
    firstChargeOn: new Date("2026-02-20"),
    notes: "Tarif à comparer avant la prochaine échéance.",
  },
  {
    id: HOSTING_EXPENSE_ID,
    name: "Hébergement web",
    companyId: id(207),
    usage: "PRO",
    category: "LOGICIEL",
    frequency: "MENSUEL",
    amountCents: 4000,
    firstChargeOn: new Date("2026-04-05"),
  },
  {
    id: id(2711),
    name: "Forfait mobile professionnel",
    usage: "PRO",
    category: "TELECOM",
    frequency: "MENSUEL",
    amountCents: 2000,
    firstChargeOn: new Date("2026-01-20"),
  },
  {
    id: id(2712),
    name: "Suite bureautique",
    companyId: id(207),
    usage: "PRO",
    category: "LOGICIEL",
    frequency: "ANNUEL",
    amountCents: 12000,
    firstChargeOn: new Date("2026-03-01"),
  },
]

const LENDERS: readonly WithId<Prisma.CompanyUncheckedCreateInput>[] = [
  {
    id: id(210),
    slug: "globex-banque",
    name: "Globex Banque",
    types: ["ETABLISSEMENT_FINANCIER"],
    zones: ["FRANCE"],
  },
  {
    id: id(211),
    slug: "initech-credit",
    name: "Initech Crédit",
    types: ["ETABLISSEMENT_FINANCIER"],
    zones: ["FRANCE"],
  },
]

// Tout est daté depuis le mois du passage : statuts, suspension en cours et courbe restent parlants quel que soit le jour.
const LOANS: readonly WithId<Prisma.LoanUncheckedCreateInput>[] = [
  {
    id: id(2801),
    name: "Prêt immobilier",
    kind: "IMMOBILIER",
    direction: "EMPRUNTE",
    companyId: id(210),
    capitalCents: 18000000,
    startedOn: monthStart(-36),
    chargeDay: 5,
    // Deux paliers : la mensualité monte dans un an.
    phases: {
      create: [
        {
          nature: "AMORTISSEMENT",
          startsOn: monthStart(-36),
          endsOn: monthEnd(11),
          rateBp: 180,
          paymentCents: 75000,
          insuranceCents: 3000,
        },
        {
          nature: "AMORTISSEMENT",
          startsOn: monthStart(12),
          rateBp: 180,
          paymentCents: 95000,
          insuranceCents: 3000,
        },
      ],
    },
    balances: {
      create: [
        { on: monthStart(-12), balanceCents: 17100000 },
        { on: monthStart(0), balanceCents: 16300000 },
      ],
    },
  },
  {
    id: id(2802),
    name: "Prêt auto",
    kind: "CONSOMMATION",
    direction: "EMPRUNTE",
    companyId: id(211),
    capitalCents: 1200000,
    startedOn: monthStart(-18),
    chargeDay: 10,
    phases: {
      create: [
        {
          nature: "AMORTISSEMENT",
          startsOn: monthStart(-18),
          rateBp: 490,
          paymentCents: 25000,
          insuranceCents: 800,
        },
      ],
    },
    balances: {
      create: [
        { on: monthStart(-12), balanceCents: 1075000 },
        { on: monthStart(0), balanceCents: 830000 },
      ],
    },
  },
  {
    id: id(2803),
    name: "Avance familiale",
    kind: "ENTRE_PROCHES",
    direction: "EMPRUNTE",
    counterpartyName: "Jane Doe",
    capitalCents: 300000,
    startedOn: monthStart(-10),
    chargeDay: 15,
    phases: {
      create: [
        {
          nature: "AMORTISSEMENT",
          startsOn: monthStart(-10),
          endsOn: monthEnd(-2),
          rateBp: 0,
          paymentCents: 10000,
          insuranceCents: 0,
        },
        {
          nature: "SUSPENSION",
          startsOn: monthStart(-1),
          endsOn: monthEnd(4),
          rateBp: 0,
          paymentCents: 0,
          insuranceCents: 0,
        },
        {
          nature: "AMORTISSEMENT",
          startsOn: monthStart(5),
          rateBp: 0,
          paymentCents: 10000,
          insuranceCents: 0,
        },
      ],
    },
    balances: { create: [{ on: monthStart(0), balanceCents: 210000 }] },
  },
  {
    id: id(2804),
    name: "Prêt travaux",
    kind: "CONSOMMATION",
    direction: "EMPRUNTE",
    companyId: id(210),
    capitalCents: 500000,
    startedOn: monthStart(-30),
    chargeDay: 20,
    phases: {
      create: [
        {
          nature: "AMORTISSEMENT",
          startsOn: monthStart(-30),
          rateBp: 300,
          paymentCents: 21000,
          insuranceCents: 0,
        },
      ],
    },
    balances: {
      create: [
        { on: monthStart(-12), balanceCents: 160000 },
        { on: monthStart(-2), balanceCents: 0 },
      ],
    },
  },
]

const yearEnd = (yearsAgo: number): Date =>
  new Date(Date.UTC(TODAY.getUTCFullYear() - yearsAgo, 11, 31))
// Le 30 juin de l'année du passage, ou le jour même tant qu'il n'est pas passé : jamais un relevé futur.
const midYear = new Date(Math.min(Date.UTC(TODAY.getUTCFullYear(), 5, 30), TODAY.getTime()))

// Sans rapport déposé ; le premier relevé d'un placement n'a pas de versé.
const PLACEMENTS: readonly WithId<Prisma.PlacementUncheckedCreateInput>[] = [
  {
    id: id(2901),
    name: "ETF Monde",
    companyId: id(210),
    category: "ACTIONS",
    vehicle: "PEA",
    targetShare: 65,
    monthlyPaymentCents: 30000,
    paymentDay: 15,
    statements: {
      create: [
        { on: yearEnd(4), valueCents: 800000 },
        { on: yearEnd(3), valueCents: 1240000, paidInCents: 360000 },
        { on: yearEnd(2), valueCents: 1750000, paidInCents: 360000 },
        { on: yearEnd(1), valueCents: 2190000, paidInCents: 360000 },
        { on: midYear, valueCents: 2420000, paidInCents: 180000 },
      ],
    },
  },
  {
    id: id(2902),
    name: "Or physique",
    companyId: id(211),
    category: "OR",
    vehicle: "Compte-titres",
    targetShare: 20,
    monthlyPaymentCents: 10000,
    paymentDay: 31,
    statements: {
      create: [
        { on: yearEnd(3), valueCents: 380000 },
        { on: yearEnd(2), valueCents: 540000, paidInCents: 120000 },
        { on: yearEnd(1), valueCents: 710000, paidInCents: 120000 },
      ],
    },
  },
  {
    id: id(2903),
    name: "Bitcoin",
    companyId: id(211),
    category: "CRYPTO",
    vehicle: "Portefeuille",
    targetShare: 15,
    monthlyPaymentCents: 5000,
    paymentDay: 5,
    statements: {
      create: [
        { on: yearEnd(2), valueCents: 310000 },
        { on: yearEnd(1), valueCents: 325000, paidInCents: 60000 },
        { on: midYear, valueCents: 395000, paidInCents: 30000 },
      ],
    },
  },
  {
    id: id(2904),
    name: "Livret",
    companyId: id(210),
    category: "EPARGNE",
    vehicle: "Livret réglementé",
    monthlyPaymentCents: 20000,
    paymentDay: 1,
    statements: {
      create: [
        { on: yearEnd(4), valueCents: 600000 },
        { on: yearEnd(3), valueCents: 858000, paidInCents: 240000 },
        { on: yearEnd(2), valueCents: 1124000, paidInCents: 240000 },
        { on: yearEnd(1), valueCents: 1391000, paidInCents: 240000 },
      ],
    },
  },
  {
    id: id(2905),
    name: "Plan retraite",
    companyId: id(211),
    category: "RETRAITE",
    vehicle: "PER",
    monthlyPaymentCents: 16000,
    paymentDay: 28,
    status: "EN_PAUSE",
    statements: {
      create: [
        { on: yearEnd(2), valueCents: 420000 },
        { on: yearEnd(1), valueCents: 640000, paidInCents: 192000 },
      ],
    },
  },
]

const BANK_ACCOUNTS: readonly WithId<Prisma.BankAccountUncheckedCreateInput>[] = [
  {
    id: id(3001),
    name: "Compte pro",
    companyId: id(210),
    kind: "PRO",
    balanceCents: 1420000,
    balanceOn: TODAY,
  },
  {
    id: id(3002),
    name: "Compte courant",
    companyId: id(211),
    kind: "PERSO",
    balanceCents: 385000,
    balanceOn: dayFromToday(-3),
  },
  {
    id: id(3003),
    name: "Livret impôts",
    companyId: id(210),
    kind: "PROVISION",
    balanceCents: 500000,
    balanceOn: monthStart(0),
  },
]

// Sans ajustement : seul un mois encore ouvert au jour du semis en porterait un.
const FORECAST_SCENARIOS: readonly WithId<Prisma.ForecastScenarioUncheckedCreateInput>[] = [
  {
    id: id(3101),
    name: "Même mission, plein temps",
    daysPerWeek: 5,
    dailyRate: 420,
    workingDays: 218,
    leaveDays: 25,
  },
  {
    id: id(3102),
    name: "Trois jours par semaine",
    daysPerWeek: 3,
    dailyRate: 600,
    workingDays: 218,
    leaveDays: 25,
    notes: "Deux jours par semaine sur mes produits",
  },
]

async function seedAdmin(): Promise<void> {
  const now = new Date()
  await prisma.user.create({
    data: {
      id: ADMIN_USER_ID,
      name: "Jane Doe",
      email: env.ADMIN_EMAIL,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    },
  })
}

async function seedLegal(): Promise<void> {
  await prisma.address.createMany({
    data: [
      {
        id: id(11),
        street: "1 rue de l'Exemple",
        postalCode: "69000",
        city: "Lyon",
        country: "FR",
      },
      {
        id: id(14),
        street: "2 avenue de l'Hébergement",
        postalCode: "75001",
        city: "Paris",
        country: "FR",
      },
    ],
  })
  await prisma.legalEntity.createMany({
    data: [
      {
        id: PUBLISHER_ENTITY_ID,
        slug: PUBLISHER_SLUG,
        name: "Jane Doe",
        legalForm: "ENTREPRENEUR_INDIVIDUEL",
        siret: "00000000000000",
        vatNumber: "FR00000000000",
        addressId: id(11),
      },
      {
        id: id(15),
        slug: "acme-hosting",
        name: "Acme Hosting",
        legalForm: "SAS",
        siret: "00000000000001",
        addressId: id(14),
      },
    ],
  })
  await prisma.publisher.create({
    data: {
      id: PUBLISHER_ID,
      legalEntityId: PUBLISHER_ENTITY_ID,
      apeCode: "6201Z",
      registrationType: "RNE",
      publicEmail: "contact@example.com",
      vatLiableSince: new Date("2026-01-01"),
      vatRegime: "REEL_NORMAL",
      vatReturnFrequency: "TRIMESTRIELLE",
    },
  })
  await prisma.dataProcessing.create({
    data: {
      id: id(16),
      slug: "seed-hosting",
      processorLegalEntityId: id(15),
      kind: "HOSTING",
      purposeFr: "Hébergement du site",
      purposeEn: "Website hosting",
      dataCategories: ["IP_ADDRESS", "TECHNICAL_LOGS"],
      retentionPolicyKey: "logsSizeCapped",
      legalBasis: "LEGITIMATE_INTERESTS",
    },
  })
}

async function seedCatalog(): Promise<void> {
  await prisma.tag.createMany({ data: [...TAGS] })
  await prisma.company.createMany({ data: [...COMPANIES] })
  await prisma.project.createMany({
    data: PROJECTS.map(({ tagIds: _tagIds, ...project }) => project),
  })
  await prisma.projectTag.createMany({
    data: PROJECTS.flatMap(({ id: projectId, tagIds }) =>
      tagIds.map((tagId, index) => ({ projectId, tagId, displayOrder: index + 1 })),
    ),
  })
  await prisma.clientMeta.createMany({ data: [...CLIENT_METAS] })
}

async function seedCrm(): Promise<void> {
  await prisma.person.createMany({ data: [...PERSONS] })
  await prisma.lead.createMany({ data: [...LEADS] })
  await prisma.contact.createMany({ data: [...CONTACTS] })
  await prisma.opportunity.createMany({ data: [...OPPORTUNITIES] })
  // Les interlocuteurs passent par la relation many-to-many, hors de portée de createMany
  for (const { correspondentIds, ...interview } of INTERVIEWS) {
    await prisma.interview.create({
      data: {
        ...interview,
        correspondents: { connect: correspondentIds.map((personId) => ({ id: personId })) },
      },
    })
  }
  await prisma.prospectingAction.createMany({ data: [...ACTIONS] })
  await prisma.signal.createMany({ data: [...SIGNALS] })
  await prisma.weeklyReview.createMany({ data: [...WEEKLY_REVIEWS] })
  await prisma.sourcingCandidate.createMany({ data: [...CANDIDATES] })
}

async function seedMissions(): Promise<void> {
  await prisma.companyTool.createMany({ data: [...COMPANY_TOOLS] })
  await prisma.contractDocument.createMany({ data: [...CONTRACT_DOCUMENTS] })
  await prisma.missionPhase.createMany({ data: [...PHASES] })
  await prisma.workstream.createMany({ data: [...WORKSTREAMS] })
  await prisma.workstreamLink.createMany({ data: [...WORKSTREAM_LINKS] })
  await prisma.workstreamEpic.createMany({ data: [...EPICS] })
  await prisma.workstreamTask.createMany({ data: [...TASKS] })
  await prisma.workstreamOpenPoint.createMany({ data: [...OPEN_POINTS] })
  await prisma.workstreamNote.createMany({ data: [...WORKSTREAM_NOTES] })
  for (const { recipientIds, ...report } of ACTIVITY_REPORTS) {
    await prisma.activityReport.create({
      data: {
        ...report,
        recipients: { connect: recipientIds.map((personId) => ({ id: personId })) },
      },
    })
  }
  await prisma.engagementJournal.createMany({ data: [...JOURNALS] })
  await prisma.engagementNote.createMany({ data: [...JOURNAL_NOTES] })
}

async function seedAccounting(): Promise<void> {
  await prisma.accountingRate.createMany({ data: [...ACCOUNTING_RATES] })
  await prisma.invoice.createMany({ data: [...INVOICES] })
  await prisma.urssafDeclaration.createMany({ data: [...URSSAF_DECLARATIONS] })
  await prisma.vatDeclaration.createMany({ data: [...VAT_DECLARATIONS] })
  await prisma.purchase.createMany({ data: [...PURCHASES] })
}

// Après la comptabilité : le rattachement vise un de ses achats.
async function seedFinances(): Promise<void> {
  await prisma.company.createMany({ data: [...SUPPLIERS] })
  await prisma.expense.createMany({ data: [...EXPENSES] })
  await prisma.purchase.update({
    where: { id: id(2602) },
    data: { expenseId: HOSTING_EXPENSE_ID },
  })
  await prisma.company.createMany({ data: [...LENDERS] })
  // Phases, restants dus et relevés s'écrivent avec leur prêt ou leur placement, hors de portée de createMany.
  for (const loan of LOANS) await prisma.loan.create({ data: loan })
  for (const placement of PLACEMENTS) await prisma.placement.create({ data: placement })
  await prisma.bankAccount.createMany({ data: [...BANK_ACCOUNTS] })
  await prisma.forecastScenario.createMany({ data: [...FORECAST_SCENARIOS] })
}

// Une base qui porte déjà des projets sans ceux du seed est une vraie base de dev : on n'y mêle rien
const alreadySeeded = (await prisma.tag.findUnique({ where: { id: SEED_MARKER_TAG_ID } })) !== null
if (alreadySeeded) {
  console.log("Seed de dev déjà appliqué")
} else if ((await prisma.project.count()) > 0) {
  throw new Error("Base non vide : le seed ne vise qu'une base neuve, lancer just db-reset d'abord")
} else {
  await seedAdmin()
  await seedLegal()
  await seedCatalog()
  await seedCrm()
  await seedMissions()
  await seedAccounting()
  await seedFinances()
  console.log("Seed de dev appliqué")
}
await prisma.$disconnect()
