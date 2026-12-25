// Le site : compte admin, éditeur et pages légales, puis le catalogue du portfolio
import type { Prisma } from "@/generated/prisma/client"

import type { SeedDates } from "./dates"
import { id, PUBLISHER_ENTITY_ID, PUBLISHER_ID, SEED_MARKER_TAG_ID, type WithId } from "./ids"

const ADMIN_USER_ID = "seed-admin"
// Slug que lisent les pages légales (src/server/queries/legal.ts)
const PUBLISHER_SLUG = "thibaud"

const TAGS: readonly WithId<Prisma.TagUncheckedCreateInput>[] = [
  {
    id: SEED_MARKER_TAG_ID,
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

const projects = ({
  monthStart,
  monthEnd,
  pastQuarterMonth,
}: SeedDates): readonly (WithId<Prisma.ProjectUncheckedCreateInput> & {
  tagIds: readonly string[]
})[] => [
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
    startedAt: monthStart(-21),
    endedAt: monthEnd(-13),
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
    // Les dates de la mission terminée
    startedAt: monthStart(pastQuarterMonth),
    endedAt: monthEnd(pastQuarterMonth + 3),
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
    startedAt: monthStart(-15),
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
    startedAt: monthStart(-8),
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

export async function seedPublisher(
  prisma: Prisma.TransactionClient,
  { now, monthStart, pastQuarterMonth }: SeedDates,
  adminEmail: string,
): Promise<void> {
  await prisma.user.create({
    data: {
      id: ADMIN_USER_ID,
      name: "Jane Doe",
      email: adminEmail,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    },
  })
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
      {
        id: id(17),
        street: "3 Example Street",
        postalCode: "94000",
        city: "San Francisco",
        country: "US",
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
      {
        id: id(18),
        slug: "acme-mail",
        name: "Acme Mail",
        legalForm: "INCORPORATED_US",
        addressId: id(17),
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
      vatLiableSince: monthStart(pastQuarterMonth),
      vatRegime: "REEL_NORMAL",
      vatReturnFrequency: "TRIMESTRIELLE",
    },
  })
  await prisma.dataProcessing.createMany({
    data: [
      {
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
      {
        id: id(19),
        slug: "seed-email",
        processorLegalEntityId: id(18),
        kind: "EMAIL_PROVIDER",
        purposeFr: "Envoi des messages du formulaire de contact",
        purposeEn: "Delivery of contact form messages",
        dataCategories: ["IDENTITY", "CONTACT"],
        retentionPolicyKey: "recipientTerms",
        legalBasis: "LEGITIMATE_INTERESTS",
        displayOrder: 1,
      },
    ],
  })
  await prisma.dataTransfer.create({
    data: {
      id: id(20),
      processingId: id(19),
      country: "US",
      framework: "DATA_PRIVACY_FRAMEWORK",
    },
  })
}

export async function seedPortfolio(
  prisma: Prisma.TransactionClient,
  dates: SeedDates,
): Promise<void> {
  const catalog = projects(dates)
  await prisma.tag.createMany({ data: [...TAGS] })
  await prisma.project.createMany({
    data: catalog.map(({ tagIds: _tagIds, ...project }) => project),
  })
  await prisma.projectTag.createMany({
    data: catalog.flatMap(({ id: projectId, tagIds }) =>
      tagIds.map((tagId, index) => ({ projectId, tagId, displayOrder: index + 1 })),
    ),
  })
  await prisma.clientMeta.createMany({ data: [...CLIENT_METAS] })
}
