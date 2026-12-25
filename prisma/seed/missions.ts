// Suivi de mission (pièces, phases, chantiers, CRA) et historique des expériences
import type { Prisma } from "@/generated/prisma/client"
import { replaceDetailsSection } from "@/lib/crm/details-sections"
import { ACTIVITY_REPORT_TEMPLATE } from "@/lib/missions/activity-report-content"

import type { SeedDates } from "./dates"
import { id, type WithId } from "./ids"

const COMPANY_TOOLS: readonly WithId<Prisma.CompanyToolUncheckedCreateInput>[] = [
  { id: id(1201), companyId: id(202), name: "Portail Globex", kind: "PRESENCE", position: 1 },
  { id: id(1202), companyId: id(201), name: "Suivi des temps", kind: "TEMPS", position: 1 },
]

// Sans fichier : le seed n'écrit rien dans les buckets
const contractDocuments = ({
  monthDay,
  monthEnd,
  pastQuarterMonth,
}: SeedDates): readonly WithId<Prisma.ContractDocumentUncheckedCreateInput>[] => [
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
    signedAt: monthDay(pastQuarterMonth, -13),
  },
]

const phases = ({
  monthStart,
  monthEnd,
  pastQuarterMonth,
}: SeedDates): readonly WithId<Prisma.MissionPhaseUncheckedCreateInput>[] => [
  {
    id: id(1401),
    opportunityId: id(502),
    contractorId: id(203),
    documentId: id(1305),
    label: "Cadrage",
    startDate: monthStart(pastQuarterMonth),
    endDate: monthEnd(pastQuarterMonth + 1),
    dailyRate: 700,
    soldDays: 20,
  },
  {
    id: id(1402),
    opportunityId: id(502),
    contractorId: id(203),
    documentId: id(1305),
    label: "Réalisation",
    startDate: monthStart(pastQuarterMonth + 2),
    endDate: monthEnd(pastQuarterMonth + 3),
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

const workstreams = ({
  day,
  monthDay,
  pastQuarterMonth,
}: SeedDates): readonly WithId<Prisma.WorkstreamUncheckedCreateInput>[] => [
  {
    id: id(1501),
    opportunityId: id(504),
    title: "Espace assuré",
    status: "EN_COURS",
    priority: "HAUTE",
    types: ["ARCHITECTURE", "DEVELOPPEMENT"],
    estimatedDays: 18,
    takenOn: day(-45),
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
    takenOn: day(-20),
  },
  {
    id: id(1503),
    opportunityId: id(504),
    title: "Cadrage des parcours",
    status: "FAIT",
    priority: "HAUTE",
    types: ["CADRAGE"],
    estimatedDays: 5,
    takenOn: day(-56),
  },
  {
    id: id(1504),
    opportunityId: id(504),
    title: "Montée en compétence de l'équipe",
    status: "EN_PAUSE",
    priority: "BASSE",
    types: ["MENTORAT", "FORMATION"],
    takenOn: day(-30),
  },
  {
    id: id(1505),
    opportunityId: id(502),
    title: "Agent de qualification",
    status: "FAIT",
    priority: "HAUTE",
    types: ["ARCHITECTURE", "DEVELOPPEMENT"],
    estimatedDays: 30,
    takenOn: monthDay(pastQuarterMonth, 5),
  },
]

// `aId` avant `bId` (CHECK de la migration)
const WORKSTREAM_LINKS: readonly WithId<Prisma.WorkstreamLinkUncheckedCreateInput>[] = [
  { id: id(1551), aId: id(1501), bId: id(1502) },
]

// La date de création ordonne les epics d'un chantier
const epics = ({
  day,
  monthDay,
  pastQuarterMonth,
}: SeedDates): readonly WithId<Prisma.WorkstreamEpicUncheckedCreateInput>[] => [
  { id: id(1601), workstreamId: id(1501), name: "Authentification", createdAt: day(-45) },
  { id: id(1602), workstreamId: id(1501), name: "Suivi des dossiers", createdAt: day(-20) },
  {
    id: id(1603),
    workstreamId: id(1505),
    name: "Qualification",
    createdAt: monthDay(pastQuarterMonth, 5),
  },
  // Un epic sans tâche : il existe dès son nom
  { id: id(1604), workstreamId: id(1501), name: "Notifications", createdAt: day(-5) },
]

const tasks = ({
  day,
  monthDay,
  pastQuarterMonth,
}: SeedDates): readonly WithId<Prisma.WorkstreamTaskUncheckedCreateInput>[] => [
  {
    id: id(1701),
    workstreamId: id(1501),
    epicId: id(1601),
    label: "Connexion par lien reçu par e-mail",
    doneOn: day(-38),
  },
  {
    id: id(1702),
    workstreamId: id(1501),
    epicId: id(1601),
    label: "Double authentification",
    doneOn: day(-31),
  },
  {
    id: id(1703),
    workstreamId: id(1501),
    epicId: id(1602),
    label: "Liste des dossiers",
    doneOn: day(-8),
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
    doneOn: day(-52),
  },
  { id: id(1710), workstreamId: id(1503), label: "Parcours validés", doneOn: day(-48) },
  {
    id: id(1711),
    workstreamId: id(1505),
    epicId: id(1603),
    label: "Grille de qualification",
    doneOn: monthDay(pastQuarterMonth + 1, 12),
  },
  {
    id: id(1712),
    workstreamId: id(1505),
    epicId: id(1603),
    label: "Agent en production",
    doneOn: monthDay(pastQuarterMonth + 3, 16),
  },
]

const openPoints = ({
  day,
}: SeedDates): readonly WithId<Prisma.WorkstreamOpenPointUncheckedCreateInput>[] => [
  {
    id: id(1801),
    workstreamId: id(1501),
    text: "Accès à l'environnement de recette",
    openedOn: day(-12),
  },
  {
    id: id(1802),
    workstreamId: id(1501),
    text: "Durée de conservation des pièces",
    openedOn: day(-35),
    resolvedOn: day(-28),
    resolution: "Cinq ans après la clôture du dossier.",
  },
]

const workstreamNotes = ({
  day,
  monthDay,
  pastQuarterMonth,
}: SeedDates): readonly WithId<Prisma.WorkstreamNoteUncheckedCreateInput>[] => [
  {
    id: id(1901),
    workstreamId: id(1501),
    date: day(-36),
    text: "Authentification montrée à l'équipe produit.",
  },
  {
    id: id(1902),
    workstreamId: id(1501),
    date: day(-7),
    text: "Première version de la liste en recette.",
  },
  {
    id: id(1903),
    workstreamId: id(1505),
    date: monthDay(pastQuarterMonth + 2, 19),
    text: "Agent testé sur cent prospects.",
  },
]

// Le gabarit de l'app, sections remplies : un titre renommé fait échouer le seed
function reportContent(recap: string, performed: string, progress: string, points: string): string {
  const sections = [
    { heading: "Présence", body: `Récap : ${recap}` },
    { heading: "Prestations réalisées", body: `- ${performed}` },
    { heading: "Avancement", body: progress },
    { heading: "Points & besoins", body: `- ${points}` },
  ]
  return sections.reduce((content, { heading, body }) => {
    const replaced = replaceDetailsSection(content, heading, body)
    if (!replaced.ok) throw new Error(`Section « ${heading} » absente du gabarit de CRA`)
    return replaced.details
  }, ACTIVITY_REPORT_TEMPLATE)
}

// Envoyés en fin de mois, sauf le mois en cours, encore en brouillon
function activityReports({
  monthStart,
  monthEnd,
  pastQuarterMonth,
  workedDaysThisMonth,
}: SeedDates): readonly (WithId<Prisma.ActivityReportUncheckedCreateInput> & {
  recipientIds: readonly string[]
})[] {
  const sentReport = (month: number) => ({ month: monthStart(month), sentAt: monthEnd(month) })
  return [
    {
      id: id(2001),
      opportunityId: id(502),
      phaseId: id(1401),
      ...sentReport(pastQuarterMonth),
      workedDays: 10,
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
      ...sentReport(pastQuarterMonth + 1),
      workedDays: 10,
      content: reportContent("10 jours", "Grille de qualification", "Cadrage terminé.", "Aucun"),
      recipientIds: [id(403)],
    },
    {
      id: id(2003),
      opportunityId: id(502),
      phaseId: id(1402),
      ...sentReport(pastQuarterMonth + 2),
      workedDays: 13,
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
      ...sentReport(pastQuarterMonth + 3),
      workedDays: 12,
      content: reportContent("12 jours", "Agent en production", "Mission terminée.", "Aucun"),
      recipientIds: [id(403)],
    },
    {
      id: id(2005),
      opportunityId: id(504),
      phaseId: id(1403),
      ...sentReport(-2),
      workedDays: 16.5,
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
      ...sentReport(-1),
      workedDays: 15,
      content: reportContent(
        "15 jours",
        "Authentification de l'espace assuré",
        "Socle terminé.",
        "Accès à l'environnement de recette",
      ),
      recipientIds: [id(401), id(402)],
    },
    {
      id: id(2007),
      opportunityId: id(504),
      phaseId: id(1404),
      month: monthStart(0),
      workedDays: workedDaysThisMonth,
      content: reportContent(
        `${String(workedDaysThisMonth).replace(".", ",")} jours`,
        "Liste des dossiers",
        "Espace assuré en cours.",
        "Accès à l'environnement de recette",
      ),
      recipientIds: [id(401), id(402)],
    },
  ]
}

const journals = ({
  monthStart,
}: SeedDates): readonly Prisma.EngagementJournalUncheckedCreateInput[] => [
  {
    opportunityId: id(502),
    exitRole: "Architecte IA",
    details:
      "# 👥 Rôle et équipe\n\nSeul sur les agents, avec trois développeurs du client.\n\n# 🛠️ Technique\n\nFastAPI, PostgreSQL et agents outillés.\n\n# 💬 Ressenti\n\nPérimètre clair, décisions rapides.\n\n# 💰 Rémunération\n\n# 🚪 Départ\n\nFin prévue au contrat.\n\n# 🎙️ Pitch\n\nUn agent qui trie les prospects avant l'équipe commerciale.\n",
  },
  {
    opportunityId: id(505),
    exitRole: "Lead développeur",
    endMonth: monthStart(-18),
    details:
      "# 👥 Rôle et équipe\n\nÉquipe de six personnes, mentorat de deux juniors.\n\n# 🛠️ Technique\n\nAngular, Node.js et Docker.\n\n# 💬 Ressenti\n\n# 💰 Rémunération\n\n# 🚪 Départ\n\nPassage en freelance.\n\n# 🎙️ Pitch\n\nDu suivi papier au télésuivi des patients.\n",
  },
]

const journalNotes = ({
  monthDay,
  pastQuarterMonth,
}: SeedDates): readonly WithId<Prisma.EngagementNoteUncheckedCreateInput>[] => [
  {
    id: id(2101),
    opportunityId: id(502),
    date: monthDay(pastQuarterMonth + 1, 20),
    text: "Cadrage validé en une réunion.",
  },
  {
    id: id(2102),
    opportunityId: id(505),
    date: monthDay(-33, 11),
    text: "Passage lead sur le module patient.",
  },
]

export async function seedMissions(
  prisma: Prisma.TransactionClient,
  dates: SeedDates,
): Promise<void> {
  await prisma.companyTool.createMany({ data: [...COMPANY_TOOLS] })
  await prisma.contractDocument.createMany({ data: [...contractDocuments(dates)] })
  await prisma.missionPhase.createMany({ data: [...phases(dates)] })
  await prisma.workstream.createMany({ data: [...workstreams(dates)] })
  await prisma.workstreamLink.createMany({ data: [...WORKSTREAM_LINKS] })
  await prisma.workstreamEpic.createMany({ data: [...epics(dates)] })
  await prisma.workstreamTask.createMany({ data: [...tasks(dates)] })
  await prisma.workstreamOpenPoint.createMany({ data: [...openPoints(dates)] })
  await prisma.workstreamNote.createMany({ data: [...workstreamNotes(dates)] })
  for (const { recipientIds, ...report } of activityReports(dates)) {
    await prisma.activityReport.create({
      data: {
        ...report,
        recipients: { connect: recipientIds.map((personId) => ({ id: personId })) },
      },
    })
  }
  await prisma.engagementJournal.createMany({ data: [...journals(dates)] })
  await prisma.engagementNote.createMany({ data: [...journalNotes(dates)] })
}
