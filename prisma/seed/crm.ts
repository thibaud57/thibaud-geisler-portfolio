// Entreprises, personnes, pipeline commercial, prospection, signaux, revues et sourcing
import type { Prisma } from "@/generated/prisma/client"

import type { SeedDates } from "./dates"
import { id, PUBLISHER_ENTITY_ID, type WithId } from "./ids"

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

const persons = ({ monthDay }: SeedDates): readonly WithId<Prisma.PersonUncheckedCreateInput>[] => [
  {
    id: id(401),
    name: "Jane Doe",
    jobRole: "CTO",
    zone: "GRAND_EST",
    email: "jane.doe@acme.example",
    companyId: id(201),
    metAt: monthDay(-22, 10),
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
  {
    id: id(406),
    name: "Morgan Blake",
    jobRole: "PRODUCT_OWNER",
    zone: "LUXEMBOURG",
    email: "morgan.blake@umbrella.example",
    companyId: id(204),
    metAt: monthDay(-1, 12),
  },
  {
    id: id(407),
    name: "Taylor Reed",
    jobRole: "MANAGER",
    zone: "GRAND_EST",
    email: "taylor.reed@soylent.example",
    companyId: id(205),
    metAt: monthDay(-2, 8),
  },
  {
    id: id(408),
    name: "Jordan Fox",
    jobRole: "C_LEVEL",
    zone: "PARIS",
    email: "jordan.fox@initech.example",
    companyId: id(203),
    metAt: monthDay(-6, 18),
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
  { personId: id(406), origin: "INBOUND", status: "NOUVEAU", channel: "REFERENCE" },
  {
    personId: id(407),
    origin: "OUTBOUND",
    status: "DISCUSSION",
    interest: "HOT",
    channel: "LINKEDIN",
    score: 7,
    budgetPoints: 2,
    needPoints: 3,
    authorityPoints: 1,
    fitPoints: 1,
  },
  {
    personId: id(408),
    origin: "OUTBOUND",
    status: "STAND_BY",
    interest: "COLD",
    channel: "COLD_EMAIL",
  },
]

const CONTACTS: readonly Prisma.ContactUncheckedCreateInput[] = [
  { personId: id(401), types: ["CLIENT"], status: "ACTIF" },
  { personId: id(405), types: ["COLLEGUE"], status: "A_RECONTACTER" },
  { personId: id(402), types: ["COMMERCIAL"], status: "ACTIF" },
]

const opportunities = ({
  monthStart,
  pastQuarterMonth,
}: SeedDates): readonly WithId<Prisma.OpportunityUncheckedCreateInput>[] => [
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
    startMonth: monthStart(2),
    durationMonths: 6,
    intermediaryId: id(202),
    clientId: id(204),
    referrerId: id(402),
  },
  // Mission terminée, en direct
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
    startMonth: monthStart(pastQuarterMonth),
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
  // Mission en cours, via une ESN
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
    startMonth: monthStart(-51),
    clientId: id(205),
  },
]

const interviews = ({
  at,
  day,
  monthDay,
  pastQuarterMonth,
}: SeedDates): readonly (WithId<Prisma.InterviewUncheckedCreateInput> & {
  correspondentIds: readonly string[]
})[] => [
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
    scheduledAt: at(day(-6), 11),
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
    scheduledAt: at(day(3), 14),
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
    scheduledAt: at(monthDay(pastQuarterMonth, -18), 10),
    correspondentIds: [id(403)],
  },
]

const actions = ({
  at,
  day,
  today,
}: SeedDates): readonly WithId<Prisma.ProspectingActionUncheckedCreateInput>[] => [
  {
    id: id(701),
    personId: id(403),
    title: "Demande de connexion",
    channel: "CONNEXION_LINKEDIN",
    status: "CONVERTI",
    occurredAt: at(day(-30), 9),
  },
  {
    id: id(702),
    personId: id(403),
    title: "Proposition d'un échange",
    channel: "DM_LINKEDIN",
    status: "REPONDU",
    occurredAt: at(day(-25), 10),
    message: "Bonjour Alex, je travaille sur des agents de qualification commerciale.",
    reply: "Volontiers, la semaine prochaine ?",
    respondedAt: at(day(-24), 15),
  },
  {
    id: id(703),
    personId: id(404),
    title: "Relance après le formulaire du site",
    channel: "EMAIL",
    status: "A_FAIRE",
    occurredAt: at(day(2), 9),
  },
  {
    id: id(704),
    personId: id(405),
    title: "Prendre des nouvelles",
    channel: "CALL",
    status: "FAIT",
    occurredAt: at(day(-10), 11),
  },
  {
    id: id(705),
    personId: id(407),
    title: "Relancer après le premier message",
    channel: "DM_LINKEDIN",
    status: "A_FAIRE",
    occurredAt: at(today, 12),
  },
  {
    id: id(706),
    personId: id(406),
    title: "Demande de connexion",
    channel: "CONNEXION_LINKEDIN",
    status: "FAIT",
    occurredAt: at(day(-3), 9),
  },
  {
    id: id(707),
    personId: id(407),
    title: "Premier message",
    channel: "DM_LINKEDIN",
    status: "FAIT",
    occurredAt: at(day(-6), 14),
    message: "Bonjour Taylor, votre équipe recrute-t-elle en renfort sur le produit ?",
  },
  {
    id: id(708),
    personId: id(402),
    title: "Candidature à la mission Angular",
    channel: "CANDIDATURE",
    status: "FAIT",
    occurredAt: at(day(-8), 16),
  },
]

// Le type suit le rattachement : signaux d'entreprise d'un côté, de personne de l'autre (CHECK de la migration)
const signals = ({ day }: SeedDates): readonly WithId<Prisma.SignalUncheckedCreateInput>[] => [
  {
    id: id(801),
    companyId: id(204),
    type: "LEVEE",
    occurredOn: day(-55),
    content: "Levée de fonds de série A annoncée.",
    sourceUrl: "https://news.example/umbrella-serie-a",
  },
  {
    id: id(802),
    companyId: id(201),
    type: "OFFRE_POSTE",
    occurredOn: day(-24),
    content: "Recherche d'un architecte logiciel en renfort.",
  },
  {
    id: id(803),
    personId: id(403),
    type: "POST",
    occurredOn: day(-36),
    content: "Retour d'expérience sur la mise en production d'agents.",
  },
]

const weeklyReviews = ({
  friday,
}: SeedDates): readonly WithId<Prisma.WeeklyReviewUncheckedCreateInput>[] => [
  {
    id: id(901),
    closingFriday: friday(1),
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
    closingFriday: friday(0),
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
  {
    id: id(903),
    closingFriday: friday(2),
    connectionsSent: 6,
    connectionsAccepted: 1,
    messagesSent: 3,
    conversationsEngaged: 1,
    activeLeads: 2,
    status: "MAUVAISE",
    motivation: "BASSE",
    blockers: "Semaine prise par la mission.",
  },
  {
    id: id(904),
    closingFriday: friday(3),
    connectionsSent: 10,
    connectionsAccepted: 4,
    messagesSent: 7,
    conversationsEngaged: 2,
    meetingsBooked: 1,
    activeLeads: 2,
    status: "BONNE",
    motivation: "NEUTRE",
  },
]

const candidates = ({
  at,
  day,
}: SeedDates): readonly WithId<Prisma.SourcingCandidateUncheckedCreateInput>[] => {
  // La purge des candidats compte depuis leur création
  const createdAt = at(day(-2), 6)
  return [
    {
      id: id(1001),
      companyName: "Hooli",
      title: "Mission Next.js de 6 mois",
      family: "OFFRE_MISSION",
      signalType: "OFFRE_POSTE",
      occurredOn: day(-17),
      relevance: "HAUTE",
      zone: "LUXEMBOURG",
      contactName: "Pat Kim",
      contactJobTitle: "Engineering manager",
      matchReason: "Stack Next.js et PostgreSQL, télétravail partiel.",
      sourceUrl: "https://jobs.example/hooli-nextjs",
      createdAt,
    },
    {
      id: id(1002),
      companyName: "Vandelay Industries",
      title: "Lancement d'une offre SaaS",
      family: "SIGNAL_ENTREPRISE",
      signalType: "NOUVEAU_PRODUIT",
      occurredOn: day(-20),
      relevance: "MOYENNE",
      zone: "GRAND_EST",
      matchReason: "Nouveau produit, équipe technique à renforcer.",
      sourceUrl: "https://news.example/vandelay-saas",
      createdAt,
    },
    {
      id: id(1003),
      companyName: "Stark Logistics",
      title: "Recrutement d'un CTO",
      family: "SIGNAL_ENTREPRISE",
      signalType: "OFFRE_POSTE",
      occurredOn: day(-27),
      relevance: "FAIBLE",
      zone: "ALLEMAGNE",
      matchReason: "Poste salarié, hors cible freelance.",
      sourceUrl: "https://jobs.example/stark-cto",
      status: "ECARTE",
      createdAt,
    },
  ]
}

export async function seedCrm(prisma: Prisma.TransactionClient, dates: SeedDates): Promise<void> {
  await prisma.company.createMany({ data: [...COMPANIES] })
  await prisma.person.createMany({ data: [...persons(dates)] })
  await prisma.lead.createMany({ data: [...LEADS] })
  await prisma.contact.createMany({ data: [...CONTACTS] })
  await prisma.opportunity.createMany({ data: [...opportunities(dates)] })
  // Les interlocuteurs passent par la relation many-to-many, hors de portée de createMany
  for (const { correspondentIds, ...interview } of interviews(dates)) {
    await prisma.interview.create({
      data: {
        ...interview,
        correspondents: { connect: correspondentIds.map((personId) => ({ id: personId })) },
      },
    })
  }
  await prisma.prospectingAction.createMany({ data: [...actions(dates)] })
  await prisma.signal.createMany({ data: [...signals(dates)] })
  await prisma.weeklyReview.createMany({ data: [...weeklyReviews(dates)] })
  await prisma.sourcingCandidate.createMany({ data: [...candidates(dates)] })
}
