// Données de dev fictives pour une base neuve (worker de pilotage, poste après db-reset). Identifiants fixes :
// un second passage se reconnaît et ne fait rien. Les dates relatives (entretien à venir) suivent le jour du passage.
import { env } from "@/env"
import type { Prisma } from "@/generated/prisma/client"
import { DEV_PROJECT_DETAILS_TEMPLATE } from "@/lib/dev/details-template"
import { prisma } from "@/lib/prisma"

const id = (n: number): string => `019b2c00-0000-7000-8000-${String(n).padStart(12, "0")}`
const daysFromNow = (days: number): Date => new Date(Date.now() + days * 86_400_000)

// Les identifiants sont optionnels dans les entrées Prisma : fixés ici, ils relient les lignes entre elles
type WithId<T> = T & { id: string }

const ADMIN_USER_ID = "seed-admin"
// Premier tag du seed : sa présence dit qu'un passage a déjà eu lieu
const SEED_MARKER_TAG_ID = id(101)
// Slug que lisent les pages légales (src/server/queries/legal.ts)
const PUBLISHER_SLUG = "thibaud"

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
]

const DEV_PROJECT_LINKS: readonly Prisma.DevProjectPublicProjectUncheckedCreateInput[] = [
  { projectId: id(303), devProjectId: id(1101) },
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
        id: id(12),
        slug: PUBLISHER_SLUG,
        name: "Jane Doe",
        legalForm: "ENTREPRENEUR_INDIVIDUEL",
        siret: "00000000000000",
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
      id: id(13),
      legalEntityId: id(12),
      apeCode: "6201Z",
      registrationType: "RNE",
      publicEmail: "contact@example.com",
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
      retentionPolicyKey: "logs1Year",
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

async function seedDev(): Promise<void> {
  await prisma.devProject.createMany({ data: [...DEV_PROJECTS] })
  await prisma.devProjectPublicProject.createMany({ data: [...DEV_PROJECT_LINKS] })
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
  await seedDev()
  await seedCrm()
  console.log("Seed de dev appliqué")
}
await prisma.$disconnect()
