import { onTestFinished, vi } from "vitest"

import type { CompanyToolKind, InterviewSide, Prisma } from "@/generated/prisma/client"
import { ENGAGEMENT_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"
import {
  companyVersion,
  contactVersion,
  leadVersion,
  projectVersion,
  recordVersion,
} from "@/lib/record-version"
import {
  accountingRateIdSchema,
  activityReportDocumentIdSchema,
  activityReportIdSchema,
  bankAccountIdSchema,
  companyIdSchema,
  companyToolIdSchema,
  contractDocumentIdSchema,
  devAuditIdSchema,
  devCardIdSchema,
  devFindingIdSchema,
  devProjectIdSchema,
  devSpecSessionIdSchema,
  engagementNoteIdSchema,
  expenseIdSchema,
  forecastScenarioIdSchema,
  invoiceIdSchema,
  loanDocumentIdSchema,
  loanIdSchema,
  missionPhaseIdSchema,
  opportunityIdSchema,
  personIdSchema,
  placementIdSchema,
  projectIdSchema,
  prospectingActionIdSchema,
  publisherIdSchema,
  purchaseIdSchema,
  signalIdSchema,
  sourcingCandidateIdSchema,
  tagIdSchema,
  urssafDeclarationIdSchema,
  vatDeclarationIdSchema,
  weeklyReviewIdSchema,
  workstreamEpicIdSchema,
  workstreamIdSchema,
  type AccountingRateId,
  workstreamTaskIdSchema,
  type ActivityReportDocumentId,
  type ActivityReportId,
  type BankAccountId,
  type CompanyId,
  type CompanyToolId,
  type ContractDocumentId,
  type EngagementNoteId,
  type ExpenseId,
  type ForecastScenarioId,
  type InvoiceId,
  type LoanDocumentId,
  type LoanId,
  type MissionPhaseId,
  type OpportunityId,
  type PlacementId,
  type PublisherId,
  type PurchaseId,
  type UrssafDeclarationId,
  type VatDeclarationId,
  type WorkstreamEpicId,
  type WorkstreamId,
  type WorkstreamTaskId,
  type DevProjectId,
  type ProjectId,
} from "@/lib/ids"
import { loanDocumentKey } from "@/lib/asset-keys"
import { DEV_PROJECT_DETAILS_TEMPLATE } from "@/lib/dev/details-template"
import { prisma } from "@/lib/prisma"
import type { JobRunTarget } from "@/server/crm/job-runs"
import { findPublisherId, PUBLISHER_SLUG } from "@/server/queries/legal"
import { loanLine, loanPhaseLine, placementLine, scenarioLine } from "@/testing/finances"
import { assertTestDatabase } from "@/testing/test-database"
import { ALL_TEST_TABLES, truncateStatement, type NonEmptyTables } from "@/testing/test-tables"

import { pullRequestFact } from "./pull-requests"

// `tables` : celles que le fichier écrit, la liste complète coûte un TRUNCATE de 26 tables par test.
export async function resetDatabase(tables: NonEmptyTables = ALL_TEST_TABLES): Promise<void> {
  const [{ name }] = await prisma.$queryRaw<[{ name: string }]>`SELECT current_database() AS name`
  assertTestDatabase(name)
  await prisma.$executeRawUnsafe(truncateStatement(tables))
}

export const SEED_USER_ID = "user-1"

export function seedUser() {
  return prisma.user.create({
    data: {
      id: SEED_USER_ID,
      name: "Jane Doe",
      email: "jane@example.com",
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  })
}

export function createProject(overrides: Partial<Prisma.ProjectCreateInput> = {}) {
  return prisma.project.create({
    data: {
      slug: "project",
      titleFr: "Projet",
      titleEn: "Project",
      descriptionFr: "d",
      descriptionEn: "d",
      type: "PERSONAL",
      status: "PUBLISHED",
      ...overrides,
    },
  })
}

// Tout projet a un ClientMeta (invariant du domaine) : `createProject` seul crée un projet nu, réservé aux tests de lecture.
export function seedProject(companyId: string, overrides: Partial<Prisma.ProjectCreateInput> = {}) {
  return createProject({
    clientMeta: { create: { workMode: "REMOTE", company: { connect: { id: companyId } } } },
    ...overrides,
  })
}

export function seedTag(overrides: Partial<Prisma.TagUncheckedCreateInput> = {}) {
  return prisma.tag.create({
    data: { slug: "react", nameFr: "React", nameEn: "React", kind: "FRAMEWORK", ...overrides },
  })
}

export function seedCompany(overrides: Partial<Prisma.CompanyCreateInput> = {}) {
  return prisma.company.create({ data: { slug: "acme", name: "Acme", ...overrides } })
}

export function seedCompanyWithLegalEntity(
  legalEntity: Partial<Prisma.LegalEntityCreateWithoutCompanyInput> = {},
) {
  return seedCompany({
    legalEntity: {
      create: {
        slug: "acme",
        name: "Acme SAS",
        address: {
          create: {
            street: "1 rue de l'Exemple",
            postalCode: "75000",
            city: "Paris",
            country: "FR",
          },
        },
        ...legalEntity,
      },
    },
  })
}

type LeadDating = Pick<Prisma.LeadUncheckedCreateWithoutPersonInput, "createdAt" | "status">

export function seedPerson(
  data: Partial<Prisma.PersonUncheckedCreateInput> = {},
  roles: { lead: boolean; contact: boolean } = { lead: true, contact: false },
  lead: LeadDating = {},
) {
  return prisma.person.create({
    data: {
      name: "John Roe",
      ...data,
      ...(roles.lead ? { lead: { create: { origin: "OUTBOUND", ...lead } } } : {}),
      ...(roles.contact ? { contact: { create: {} } } : {}),
    },
  })
}

// Un lead daté et au statut choisi : sa conservation se compte depuis `createdAt`.
export const seedLeadAt = (
  lead: LeadDating,
  data: Partial<Prisma.PersonUncheckedCreateInput> = {},
) => seedPerson({ name: "Jane Doe", ...data }, { lead: true, contact: false }, lead)

export const seedEsn = () =>
  seedCompany({ slug: "esn", name: "Esn Corp", types: ["ESN_RECRUTEMENT"] })

export async function seedOpportunity(data: Partial<Prisma.OpportunityUncheckedCreateInput> = {}) {
  const row = await prisma.opportunity.create({ data: { title: "Plateforme data", ...data } })
  return opportunityIdSchema.parse(row.id)
}

export const seedAcceptedOpportunity = (
  data: Partial<Prisma.OpportunityUncheckedCreateInput> = {},
) => seedOpportunity({ status: "ACCEPTEE", contract: "FREELANCE", ...data })

export async function seedContractDocument(
  companyId: CompanyId,
  data: Partial<Prisma.ContractDocumentUncheckedCreateInput> = {},
): Promise<ContractDocumentId> {
  const row = await prisma.contractDocument.create({
    data: { companyId, kind: "BON_DE_COMMANDE", ...data },
  })
  return contractDocumentIdSchema.parse(row.id)
}

export async function seedMissionPhase(
  opportunityId: OpportunityId,
  contractorId: CompanyId,
  data: Partial<Prisma.MissionPhaseUncheckedCreateInput> = {},
): Promise<MissionPhaseId> {
  const row = await prisma.missionPhase.create({
    data: {
      opportunityId,
      contractorId,
      label: "BDC T1",
      startDate: new Date("2027-01-04"),
      endDate: new Date("2027-03-31"),
      dailyRate: 600,
      soldDays: 60,
      ...data,
    },
  })
  return missionPhaseIdSchema.parse(row.id)
}

export async function seedActivityReport(
  opportunityId: OpportunityId,
  phaseId: MissionPhaseId,
  data: Partial<Prisma.ActivityReportUncheckedCreateInput> = {},
): Promise<ActivityReportId> {
  const row = await prisma.activityReport.create({
    data: {
      opportunityId,
      phaseId,
      month: new Date("2027-01-01"),
      workedDays: 19.5,
      ...data,
    },
  })
  return activityReportIdSchema.parse(row.id)
}

export async function seedActivityReportDocument(
  reportId: ActivityReportId,
  toolId: CompanyToolId | null,
  data: Partial<Prisma.ActivityReportDocumentUncheckedCreateInput> = {},
): Promise<ActivityReportDocumentId> {
  const row = await prisma.activityReportDocument.create({
    data: {
      reportId,
      toolId,
      toolName: "Timesheet",
      fileKey: `freelance/missions/cra/${reportId}/${crypto.randomUUID()}.png`,
      fileName: "capture.png",
      size: 1024,
      ...data,
    },
  })
  return activityReportDocumentIdSchema.parse(row.id)
}

export async function seedPublisher(
  data: Partial<Prisma.PublisherUncheckedCreateInput> = {},
): Promise<PublisherId> {
  const legalEntityId =
    data.legalEntityId ??
    (await prisma.legalEntity.create({ data: { slug: PUBLISHER_SLUG, name: "Jane Doe EI" } })).id
  const row = await prisma.publisher.create({
    data: {
      apeCode: "6201Z",
      registrationType: "RNE",
      publicEmail: "jane@example.com",
      ...data,
      legalEntityId,
    },
  })
  return publisherIdSchema.parse(row.id)
}

export async function seedAccountingRate(
  data: Partial<Prisma.AccountingRateUncheckedCreateInput> = {},
): Promise<AccountingRateId> {
  const publisherId = data.publisherId ?? (await findPublisherId()) ?? (await seedPublisher())
  const row = await prisma.accountingRate.create({
    data: {
      validFrom: new Date("2027-01-01"),
      contributionRateBp: 2580,
      withAcre: false,
      taxProvisionRateBp: 1000,
      ...data,
      publisherId,
    },
  })
  return accountingRateIdSchema.parse(row.id)
}

export async function seedInvoice(
  data: Pick<Prisma.InvoiceUncheckedCreateInput, "opportunityId" | "phaseId" | "contractorId"> &
    Partial<Prisma.InvoiceUncheckedCreateInput>,
): Promise<InvoiceId> {
  const row = await prisma.invoice.create({
    data: {
      month: new Date("2027-01-01"),
      number: "F202701-1",
      issuedOn: new Date("2027-01-31"),
      unit: "JOUR",
      quantity: 19.5,
      dailyRate: 600,
      vatRateBp: 2000,
      ...data,
    },
  })
  return invoiceIdSchema.parse(row.id)
}

export async function seedUrssafDeclaration(
  data: Partial<Prisma.UrssafDeclarationUncheckedCreateInput> = {},
): Promise<UrssafDeclarationId> {
  const row = await prisma.urssafDeclaration.create({
    data: { month: new Date("2027-02-01"), dueOn: new Date("2027-03-31"), ...data },
  })
  return urssafDeclarationIdSchema.parse(row.id)
}

export async function seedVatDeclaration(
  data: Pick<Prisma.VatDeclarationUncheckedCreateInput, "kind" | "periodStart" | "periodEnd"> &
    Partial<Prisma.VatDeclarationUncheckedCreateInput>,
): Promise<VatDeclarationId> {
  const row = await prisma.vatDeclaration.create({ data })
  return vatDeclarationIdSchema.parse(row.id)
}

export async function seedPurchase(
  data: Partial<Prisma.PurchaseUncheckedCreateInput> = {},
): Promise<PurchaseId> {
  const row = await prisma.purchase.create({
    data: {
      label: "Écran 27 pouces",
      supplier: "Acme Store",
      category: "MATERIEL",
      vatKind: "FACTUREE",
      htCents: 100000,
      vatCents: 20000,
      professionalShare: 100,
      issuedOn: new Date("2027-01-12"),
      paidOn: new Date("2027-01-12"),
      fileKey: `freelance/comptabilite/achats/${crypto.randomUUID()}.pdf`,
      fileName: "facture.pdf",
      size: 1024,
      ...data,
    },
  })
  return purchaseIdSchema.parse(row.id)
}

// Service étranger facturé sans TVA : 108 € HT, 21,60 € autoliquidés.
export const seedSelfAssessedPurchase = (data: Partial<Prisma.PurchaseUncheckedCreateInput> = {}) =>
  seedPurchase({
    label: "Hébergement",
    category: "LOGICIEL",
    vatKind: "AUTOLIQUIDEE",
    htCents: 10800,
    vatCents: null,
    issuedOn: new Date("2027-01-05"),
    paidOn: null,
    ...data,
  })

// Matériel à 30 € de TVA, payé en janvier : saisi après la déclaration du mois, il part en rattrapage.
export const seedKeyboard = () =>
  seedPurchase({
    label: "Clavier",
    htCents: 15000,
    vatCents: 3000,
    issuedOn: new Date("2027-01-20"),
    paidOn: new Date("2027-01-20"),
  })

export async function seedExpense(
  data: Partial<Prisma.ExpenseUncheckedCreateInput> = {},
): Promise<ExpenseId> {
  const row = await prisma.expense.create({
    data: {
      name: "Hébergement web",
      usage: "PRO",
      category: "LOGICIEL",
      frequency: "MENSUEL",
      amountCents: 10800,
      firstChargeOn: new Date("2026-09-01"),
      ...data,
    },
  })
  return expenseIdSchema.parse(row.id)
}

// Rejouable : deux prêts, placements ou comptes semés dans un même test partagent l'établissement.
export async function seedInstitution(slug: string, name: string) {
  const institution = await prisma.company.upsert({
    where: { slug },
    create: { slug, name, types: ["ETABLISSEMENT_FINANCIER"] },
    update: {},
  })
  return institution.id
}

export async function seedBankAccount(
  data: Partial<Prisma.BankAccountUncheckedCreateInput> = {},
): Promise<BankAccountId> {
  const companyId = data.companyId ?? (await seedInstitution("globex-banque", "Globex Banque"))
  const row = await prisma.bankAccount.create({
    data: {
      name: "Compte courant",
      kind: "PERSO",
      balanceCents: 560000,
      balanceOn: new Date("2027-03-10"),
      ...data,
      companyId,
    },
  })
  return bankAccountIdSchema.parse(row.id)
}

export async function seedForecastScenario(
  data: Partial<Prisma.ForecastScenarioUncheckedCreateInput> = {},
): Promise<ForecastScenarioId> {
  const row = await prisma.forecastScenario.create({
    data: { name: "Trois jours par semaine", ...scenarioLine(), ...data },
  })
  return forecastScenarioIdSchema.parse(row.id)
}

export async function seedForecastAdjustment(
  data: Partial<Prisma.ForecastAdjustmentUncheckedCreateInput> = {},
): Promise<void> {
  await prisma.forecastAdjustment.create({
    data: { month: new Date("2027-04-01"), days: 12, dailyRate: 650, ...data },
  })
}

// Une entreprise n'est semée que si `loan` ne dit rien de la contrepartie.
export async function seedLoan({
  loan = {},
  phases = [loanPhaseLine()],
  balances = [...loanLine().balances],
}: {
  loan?: Partial<Prisma.LoanUncheckedCreateInput>
  phases?: Prisma.LoanPhaseCreateWithoutLoanInput[]
  balances?: Prisma.LoanBalanceCreateWithoutLoanInput[]
} = {}): Promise<LoanId> {
  const companyId =
    loan.companyId === undefined && loan.counterpartyName === undefined
      ? await seedInstitution("globex-banque", "Globex Banque")
      : loan.companyId
  const { direction, capitalCents, startedOn, chargeDay } = loanLine()
  const row = await prisma.loan.create({
    data: {
      name: "Prêt auto",
      kind: "CONSOMMATION",
      direction,
      capitalCents,
      startedOn,
      chargeDay,
      ...loan,
      companyId,
      phases: { create: phases },
      balances: { create: balances },
    },
  })
  return loanIdSchema.parse(row.id)
}

export async function seedLoanDocument(
  loanId: LoanId,
  data: Partial<Prisma.LoanDocumentUncheckedCreateInput> = {},
): Promise<LoanDocumentId> {
  const row = await prisma.loanDocument.create({
    data: {
      fileKey: loanDocumentKey(crypto.randomUUID(), "pdf"),
      fileName: "offre.pdf",
      size: 1024,
      ...data,
      loanId,
    },
  })
  return loanDocumentIdSchema.parse(row.id)
}

export async function seedPlacement({
  placement = {},
  statements = placementLine().statements,
}: {
  placement?: Partial<Prisma.PlacementUncheckedCreateInput>
  statements?: readonly Prisma.PlacementStatementCreateWithoutPlacementInput[]
} = {}): Promise<PlacementId> {
  const companyId = placement.companyId ?? (await seedInstitution("globex-bourse", "Globex Bourse"))
  const { category, status, targetShare, monthlyPaymentCents, paymentDay } = placementLine()
  const row = await prisma.placement.create({
    data: {
      name: "ETF Monde",
      vehicle: "PEA",
      category,
      status,
      targetShare,
      monthlyPaymentCents,
      paymentDay,
      ...placement,
      companyId,
      statements: { create: [...statements] },
    },
  })
  return placementIdSchema.parse(row.id)
}

// Clés des périodes que sèment `seedFebruaryPayments`, `seedFebruaryReturn` et `seedJulyDeposit`.
export const FEBRUARY = "urssaf:2027-02"
export const FEBRUARY_RETURN = "vat:CA3_MENSUELLE:2027-02-01"
export const JULY_DEPOSIT = "vat:ACOMPTE_3514:2026-07-01"

type VatDeclarationData = Partial<Prisma.VatDeclarationUncheckedCreateInput>

export const seedFebruaryReturn = (data: VatDeclarationData = {}) =>
  seedVatDeclaration({
    kind: "CA3_MENSUELLE",
    periodStart: new Date("2027-02-01"),
    periodEnd: new Date("2027-02-28"),
    ...data,
  })

export const seedJulyDeposit = (data: VatDeclarationData = {}) =>
  seedVatDeclaration({
    kind: "ACOMPTE_3514",
    periodStart: new Date("2026-07-01"),
    periodEnd: new Date("2026-07-31"),
    depositCents: 100000,
    ...data,
  })

// Mission d'Acme portée par Globex (`data` comme `seedClientMission`), avec sa phase contractée par Globex et de quoi y poser des factures.
export async function seedClientPhase(data: Partial<Prisma.OpportunityUncheckedCreateInput> = {}) {
  const mission = await seedClientMission(data)
  const phaseId = await seedMissionPhase(mission.opportunityId, mission.globex)
  const invoice = (overrides: Partial<Prisma.InvoiceUncheckedCreateInput> = {}) =>
    seedInvoice({
      opportunityId: mission.opportunityId,
      phaseId,
      contractorId: mission.globex,
      ...overrides,
    })
  return { ...mission, phaseId, invoice }
}

export async function seedReportedMission(
  report: Partial<Prisma.ActivityReportUncheckedCreateInput> = {},
) {
  const mission = await seedClientPhase()
  const reportId = await seedActivityReport(mission.opportunityId, mission.phaseId, report)
  return { ...mission, reportId }
}

export const seedInvoicedMission = async () => (await seedClientPhase()).invoice

// Une facture par mission et par mois, numéro unique : chaque rang prend son mois de 2027.
export const invoiceOfRank = (rank: number) => ({
  month: new Date(`2027-0${rank}-01`),
  issuedOn: new Date(`2027-0${rank}-28`),
  number: `F20270${rank}-${rank}`,
})

// 11 700 € et 12 000 € HT payés en février 2027.
export async function seedFebruaryPayments() {
  const seed = await seedInvoicedMission()
  const first = await seed({ paidOn: new Date("2027-02-15") })
  const second = await seed({
    ...invoiceOfRank(2),
    quantity: 20,
    paidOn: new Date("2027-02-28"),
  })
  return { first, second }
}

export const seedMonthlyVatPublisher = () =>
  seedPublisher({
    vatLiableSince: new Date("2027-01-01"),
    vatRegime: "REEL_NORMAL",
    vatReturnFrequency: "MENSUELLE",
  })

export async function seedWorkstream(
  opportunityId: OpportunityId,
  data: Partial<Prisma.WorkstreamUncheckedCreateInput> = {},
): Promise<WorkstreamId> {
  const row = await prisma.workstream.create({
    data: {
      opportunityId,
      title: "Refonte du moteur de recherche",
      priority: "HAUTE",
      types: ["ARCHITECTURE"],
      takenOn: new Date("2027-01-04"),
      ...data,
    },
  })
  return workstreamIdSchema.parse(row.id)
}

export async function seedWorkstreamEpic(
  workstreamId: WorkstreamId,
  data: Partial<Prisma.WorkstreamEpicUncheckedCreateInput> = {},
): Promise<WorkstreamEpicId> {
  const row = await prisma.workstreamEpic.create({ data: { workstreamId, name: "Lot 1", ...data } })
  return workstreamEpicIdSchema.parse(row.id)
}

export async function seedWorkstreamTask(
  workstreamId: WorkstreamId,
  data: Partial<Prisma.WorkstreamTaskUncheckedCreateInput> = {},
): Promise<WorkstreamTaskId> {
  const row = await prisma.workstreamTask.create({
    data: { workstreamId, label: "Brancher l'indexeur sur la file", ...data },
  })
  return workstreamTaskIdSchema.parse(row.id)
}

export async function seedDevProject(data: Partial<Prisma.DevProjectUncheckedCreateInput> = {}) {
  const row = await prisma.devProject.create({
    data: {
      name: "Agent de veille",
      description: "Veille automatisée pour Acme",
      details: DEV_PROJECT_DETAILS_TEMPLATE,
      ...data,
    },
  })
  return devProjectIdSchema.parse(row.id)
}

export async function seedDevCard(
  data: { projectId: string } & Partial<Prisma.DevCardUncheckedCreateInput>,
) {
  const row = await prisma.devCard.create({
    data: {
      title: "Notifier les alertes",
      type: "FEATURE",
      priority: "MOYENNE",
      origin: "ADMIN",
      ...data,
    },
  })
  return devCardIdSchema.parse(row.id)
}

export function seedDevCardRun(
  data: { cardId: string } & Partial<Prisma.DevCardRunUncheckedCreateInput>,
) {
  return prisma.devCardRun.create({
    data: {
      runId: crypto.randomUUID(),
      type: "IMPLEMENTATION",
      branch: "feat/alertes",
      status: "RUNNING",
      runCreatedAt: new Date("2027-01-04T09:00:00Z"),
      runUpdatedAt: new Date("2027-01-04T09:00:00Z"),
      ...data,
    },
  })
}

/** Un audit dont le run court encore : ses constats ne sont pas lus. */
export async function seedDevAudit(
  data: { projectId: string } & Partial<Prisma.DevAuditUncheckedCreateInput>,
) {
  const row = await prisma.devAudit.create({
    data: {
      runId: crypto.randomUUID(),
      status: "RUNNING",
      runCreatedAt: new Date("2027-01-04T09:00:00Z"),
      ...data,
    },
  })
  return devAuditIdSchema.parse(row.id)
}

/** Un audit soldé : il ne passe `DONE` qu'une fois ses constats lus. */
export const seedDoneDevAudit = (data: Parameters<typeof seedDevAudit>[0]) =>
  seedDevAudit({ status: "DONE", findingsReadAt: new Date("2027-01-04T09:12:00Z"), ...data })

/** Un découpage dont le run court encore, avec le premier tour que toute session a. */
export async function seedDevSpecSession(
  data: { projectId: string } & Partial<Prisma.DevSpecSessionUncheckedCreateInput>,
) {
  const {
    runId = crypto.randomUUID(),
    runCreatedAt = new Date("2027-01-04T09:00:00Z"),
    abandonedAt,
  } = data
  const row = await prisma.devSpecSession.create({
    data: {
      type: "DECOUPAGE",
      feature: "Alertes",
      newFeature: false,
      status: "RUNNING",
      runUpdatedAt: new Date("2027-01-04T09:00:00Z"),
      ...data,
      runId,
      runCreatedAt,
      turns: { create: { runId, runCreatedAt, abandonedAt } },
    },
  })
  return devSpecSessionIdSchema.parse(row.id)
}

export function seedDevSpecTurn(
  data: { sessionId: string } & Partial<Prisma.DevSpecTurnUncheckedCreateInput>,
) {
  return prisma.devSpecTurn.create({
    data: {
      runId: crypto.randomUUID(),
      runCreatedAt: new Date("2027-01-04T09:00:00Z"),
      ...data,
    },
  })
}

export async function seedDevFinding(
  data: { auditId: string } & Partial<Prisma.DevFindingUncheckedCreateInput>,
) {
  const row = await prisma.devFinding.create({
    data: {
      position: 0,
      severity: "HAUTE",
      category: "QUALITY",
      title: "Flux lu sans délai d'expiration",
      detail: "Un flux qui ne répond pas bloque la collecte.",
      path: "src/feed.ts",
      line: 42,
      ...data,
    },
  })
  return devFindingIdSchema.parse(row.id)
}

export function seedDevPullRequest(
  data: { projectId: string } & Partial<Prisma.DevPullRequestUncheckedCreateInput>,
) {
  return prisma.devPullRequest.create({ data: { ...pullRequestFact(), ...data } })
}

export const storedDevCard = (id: string) => prisma.devCard.findUniqueOrThrow({ where: { id } })

export const januaryMorning = (day: number) => new Date(Date.UTC(2027, 0, day, 9))

/** Le statut d'une carte et sa pull request, « 148 OPEN ». */
export async function storedCardPullRequest(id: string) {
  const { status, pullRequest } = await prisma.devCard.findUniqueOrThrow({
    where: { id },
    select: { status: true, pullRequest: { select: { number: true, state: true } } },
  })
  return { status, pullRequest: pullRequest && `${pullRequest.number} ${pullRequest.state}` }
}

export async function seedPublicProjects(
  type: "CLIENT" | "PERSONAL" = "PERSONAL",
): Promise<[ProjectId, ProjectId]> {
  const company = await seedCompany()
  const seedOne = async (slug: string) =>
    projectIdSchema.parse((await seedProject(company.id, { slug, type })).id)
  return [await seedOne("one"), await seedOne("two")]
}

export const linkPublicProject = (devProjectId: DevProjectId, projectId: ProjectId) =>
  prisma.devProjectPublicProject.create({ data: { devProjectId, projectId } })

export function seedEngagementJournal(
  opportunityId: OpportunityId,
  data: Partial<Prisma.EngagementJournalUncheckedCreateInput> = {},
) {
  return prisma.engagementJournal.create({
    data: { opportunityId, details: ENGAGEMENT_DETAILS_TEMPLATE, ...data },
  })
}

export async function seedEngagementNote(
  opportunityId: OpportunityId,
  data: Partial<Prisma.EngagementNoteUncheckedCreateInput> = {},
): Promise<EngagementNoteId> {
  const row = await prisma.engagementNote.create({
    data: {
      opportunityId,
      date: new Date("2027-01-04"),
      text: "Point d'étape avec l'équipe",
      ...data,
    },
  })
  return engagementNoteIdSchema.parse(row.id)
}

// Un CRA d'une mission acceptée dont la personne est destinataire, `sentAt` posé ou non.
export async function seedReportWithRecipient(
  personId: string,
  sentAt: Date | null,
): Promise<ActivityReportId> {
  const contractor = await seedCompany({ slug: "contractor", name: "Globex" })
  const opportunityId = await seedAcceptedOpportunity()
  const phaseId = await seedMissionPhase(opportunityId, companyIdOf(contractor))
  return seedActivityReport(opportunityId, phaseId, {
    sentAt,
    recipients: { connect: { id: personId } },
  })
}

export async function seedCompanyTool(
  companyId: string,
  name: string,
  position = 0,
  kind: CompanyToolKind = "AUTRE",
): Promise<CompanyToolId> {
  const row = await prisma.companyTool.create({ data: { companyId, name, position, kind } })
  return companyToolIdSchema.parse(row.id)
}

export function seedInterview(
  opportunityId: string,
  side: InterviewSide = "CLIENT_FINAL",
  overrides: Partial<Prisma.InterviewUncheckedCreateInput> = {},
) {
  return prisma.interview.create({
    data: {
      opportunityId,
      side,
      type: "TECHNIQUE",
      scheduledAt: "2026-10-28T13:00:00Z",
      ...overrides,
    },
  })
}

export function seedSourcingCandidate(
  overrides: Partial<Prisma.SourcingCandidateCreateInput> = {},
) {
  return prisma.sourcingCandidate.create({
    data: {
      companyName: "Acme",
      title: "Mission freelance : agents IA",
      family: "OFFRE_MISSION",
      signalType: "OFFRE_POSTE",
      occurredOn: new Date("2026-10-27"),
      relevance: "HAUTE",
      contactName: "Jane Doe",
      contactJobTitle: "CTO",
      matchReason: "Offre directe",
      sourceUrl: "https://jobs.example.com/offres/123",
      ...overrides,
    },
  })
}

// `sourceUrl` est unique : un test qui seede plusieurs candidats ne peut pas garder celle par défaut.
export const seedUniqueSourcingCandidate = (
  overrides: Partial<Prisma.SourcingCandidateCreateInput> = {},
) =>
  seedSourcingCandidate({
    sourceUrl: `https://jobs.example.com/offres/${crypto.randomUUID()}`,
    ...overrides,
  })

export const OPTED_OUT_AT = new Date("2026-10-01T00:00:00Z")

// Un lead opposé n'a plus de nom : seuls ses identifiants permettent de le retrouver.
export const seedOptedOutLead = (
  identity: { email?: string; linkedinUrl?: string } = { email: "john.roe@example.com" },
) => seedPerson({ name: null, optedOutAt: OPTED_OUT_AT, ...identity })

// Semaine close le vendredi 2026-10-30 (du samedi 24 au vendredi 30, heure de Paris) : une action ou un entretien hors de ses bornes prouve qu'ils ne comptent pas.
export const CLOSED_WEEK_FRIDAY = "2026-10-30"

export const CLOSED_WEEK_COUNTS = {
  connectionsSent: 2,
  connectionsAccepted: 1,
  messagesSent: 2,
  conversationsEngaged: 1,
  refusalsReceived: 1,
  meetingsBooked: 2,
  interviewsHeld: 2,
  activeLeads: 1,
} as const

export async function seedClosedWeek(): Promise<void> {
  const jane = await seedPerson({ name: "Jane Doe" })
  await prisma.lead.update({ where: { personId: jane.id }, data: { status: "DISCUSSION" } })
  const action = (
    data: Omit<Prisma.ProspectingActionUncheckedCreateInput, "personId" | "title">,
  ) => ({
    personId: jane.id,
    title: "Action de la semaine",
    ...data,
  })
  await prisma.prospectingAction.createMany({
    data: [
      action({ channel: "CONNEXION_LINKEDIN", status: "FAIT", occurredAt: "2026-10-26T09:00:00Z" }),
      action({
        channel: "CONNEXION_LINKEDIN",
        status: "REPONDU",
        occurredAt: "2026-10-27T09:00:00Z",
        respondedAt: "2026-10-28T09:00:00Z",
      }),
      action({
        channel: "DM_LINKEDIN",
        status: "CONVERTI",
        occurredAt: "2026-10-27T10:00:00Z",
        respondedAt: "2026-10-29T10:00:00Z",
      }),
      action({
        channel: "DM_LINKEDIN",
        status: "REFUSE",
        occurredAt: "2026-10-27T11:00:00Z",
        respondedAt: "2026-10-29T11:00:00Z",
      }),
      action({
        channel: "CANDIDATURE",
        status: "CONVERTI",
        occurredAt: "2026-10-27T12:00:00Z",
        respondedAt: "2026-10-29T12:00:00Z",
      }),
      action({ channel: "CALL", status: "FAIT", occurredAt: "2026-10-29T14:00:00Z" }),
      action({ channel: "CONNEXION_LINKEDIN", status: "FAIT", occurredAt: "2026-10-31T09:00:00Z" }),
    ],
  })
  const opportunity = await prisma.opportunity.create({ data: { title: "Plateforme data" } })
  const interview = (scheduledAt: string): Prisma.InterviewCreateManyInput => ({
    opportunityId: opportunity.id,
    side: "CLIENT_FINAL",
    type: "TECHNIQUE",
    status: "FAIT",
    scheduledAt,
  })
  await prisma.interview.createMany({
    data: [interview("2026-10-28T13:00:00Z"), interview("2026-10-23T13:00:00Z")],
  })
}

export const MONDAY_MIDNIGHT_IN_PARIS = new Date("2026-11-22T23:00:00Z")

export const seedAction = (
  personId: string,
  data: Partial<Prisma.ProspectingActionUncheckedCreateInput> = {},
) =>
  prisma.prospectingAction.create({
    data: {
      title: "Relance proposition",
      personId,
      channel: "DM_LINKEDIN",
      occurredAt: MONDAY_MIDNIGHT_IN_PARIS,
      ...data,
    },
  })

export const SIGNAL_DAY = new Date("2026-09-14T00:00:00.000Z")

export const seedSignal = (
  owner: { companyId: string } | { personId: string },
  data: Partial<Prisma.SignalUncheckedCreateInput> = {},
) =>
  prisma.signal.create({
    data: {
      type: "personId" in owner ? "POST" : "OFFRE_POSTE",
      occurredOn: SIGNAL_DAY,
      content: "Recrute deux développeurs IA",
      ...owner,
      ...data,
    },
  })

export const REVIEW_DAY = new Date(`${CLOSED_WEEK_FRIDAY}T00:00:00.000Z`)

export const seedReview = (data: Partial<Prisma.WeeklyReviewCreateInput> = {}) =>
  prisma.weeklyReview.create({
    data: { closingFriday: REVIEW_DAY, connectionsSent: 5, activeLeads: 7, ...data },
  })

type TransactionWork = (tx: Prisma.TransactionClient) => Promise<unknown>

export const sequence = (length: number) => Array.from({ length }, (_, index) => index + 1)

export const slugsAndOrders = (rows: readonly { slug: string; displayOrder: number }[]) => ({
  slugs: rows.map(({ slug }) => slug),
  orders: rows.map(({ displayOrder }) => displayOrder),
})

export async function storedProjectTags(projectId: string) {
  const links = await prisma.projectTag.findMany({
    where: { projectId },
    orderBy: { displayOrder: "asc" },
    include: { tag: true },
  })
  return slugsAndOrders(links.map(({ tag, displayOrder }) => ({ slug: tag.slug, displayOrder })))
}

export const idOf = (person: { id: string }) => personIdSchema.parse(person.id)

export const tagIdOf = (tag: { id: string }) => tagIdSchema.parse(tag.id)

export const projectIdOf = (project: { id: string }) => projectIdSchema.parse(project.id)

export const companyIdOf = (company: { id: string }) => companyIdSchema.parse(company.id)

export const seedCompanyId = (overrides: Parameters<typeof seedCompany>[0] = {}) =>
  seedCompany(overrides).then(companyIdOf)

export const seedGlobex = () => seedCompanyId({ slug: "globex", name: "Globex" })

export const seedInitech = () => seedCompanyId({ slug: "initech", name: "Initech" })

export const CDI_START_MONTH = new Date("2022-04-01")

// Acme cliente finale d'un CDI accepté démarré en `CDI_START_MONTH` (`data` pour le titre, le rôle, etc.).
export async function seedAcmeCdi(data: Partial<Prisma.OpportunityUncheckedCreateInput> = {}) {
  const acme = await seedCompanyId({ types: ["CLIENT_FINAL"] })
  return seedAcceptedOpportunity({
    clientId: acme,
    contract: "CDI",
    startMonth: CDI_START_MONTH,
    ...data,
  })
}

// Acme cliente, Globex intermédiaire et cocontractant d'une mission acceptée (`data` pour le statut, le titre, etc.).
export async function seedClientMission(
  data: Partial<Prisma.OpportunityUncheckedCreateInput> = {},
) {
  const acme = await seedCompanyId()
  const globex = await seedCompanyId({ slug: "globex", name: "Globex" })
  const opportunityId = await seedAcceptedOpportunity({
    clientId: acme,
    intermediaryId: globex,
    ...data,
  })
  return { acme, globex, opportunityId }
}

export const actionIdOf = (action: { id: string }) => prospectingActionIdSchema.parse(action.id)

export const signalIdOf = (signal: { id: string }) => signalIdSchema.parse(signal.id)

export const reviewIdOf = (review: { id: string }) => weeklyReviewIdSchema.parse(review.id)

export const candidateIdOf = (candidate: { id: string }) =>
  sourcingCandidateIdSchema.parse(candidate.id)

export const PAGE_TARGET = { kind: "page" } as const satisfies JobRunTarget

export async function seedCompanyTarget(overrides: Parameters<typeof seedCompany>[0] = {}) {
  const company = await seedCompany(overrides)
  return { kind: "company", companyId: companyIdOf(company) } as const satisfies JobRunTarget
}

export async function seedPersonTarget() {
  return { kind: "person", personId: idOf(await seedPerson()) } as const satisfies JobRunTarget
}

export async function seedCandidateTarget(
  overrides: Parameters<typeof seedSourcingCandidate>[0] = {},
) {
  const candidate = await seedSourcingCandidate(overrides)
  return {
    kind: "candidate",
    candidateId: candidateIdOf(candidate),
  } as const satisfies JobRunTarget
}

export async function seedMissionTarget(
  data: Partial<Prisma.OpportunityUncheckedCreateInput> = {},
) {
  return {
    kind: "mission",
    opportunityId: await seedAcceptedOpportunity(data),
  } as const satisfies JobRunTarget
}

export const storedAction = (id: string) =>
  prisma.prospectingAction.findUniqueOrThrow({ where: { id } })

export const storedSignal = (id: string) => prisma.signal.findUniqueOrThrow({ where: { id } })

export const storedCandidate = (id: string) =>
  prisma.sourcingCandidate.findUniqueOrThrow({ where: { id } })

export const storedCompanyWithLegalEntity = (id: string) =>
  prisma.company.findUniqueOrThrow({
    where: { id },
    include: { legalEntity: { include: { address: true } } },
  })

export const storedLead = (personId: string) =>
  prisma.lead.findUniqueOrThrow({ where: { personId } })

export const storedReview = (id: string) => prisma.weeklyReview.findUniqueOrThrow({ where: { id } })

export const storedInvoice = (id: string) => prisma.invoice.findUniqueOrThrow({ where: { id } })

export const storedPurchase = (id: string) => prisma.purchase.findUniqueOrThrow({ where: { id } })

export const storedExpense = (id: string) => prisma.expense.findUniqueOrThrow({ where: { id } })

export const storedBankAccount = (id: string) =>
  prisma.bankAccount.findUniqueOrThrow({ where: { id } })

export const storedForecastScenario = (id: string) =>
  prisma.forecastScenario.findUniqueOrThrow({ where: { id } })

export const loadPerson = (id: string) =>
  prisma.person.findUniqueOrThrow({ where: { id }, include: { lead: true, contact: true } })

// Version que le formulaire lirait pour une fiche d'une seule table, relue en base. Une fiche aux parties multiples a la sienne ci-dessous.
export async function storedRecordVersion(row: Promise<{ updatedAt: Date }>): Promise<string> {
  return recordVersion([(await row).updatedAt])
}

export async function storedLeadVersion(personId: string): Promise<string> {
  const lead = await prisma.lead.findUniqueOrThrow({
    where: { personId },
    include: { person: true },
  })
  return leadVersion(lead)
}

export async function storedContactVersion(personId: string): Promise<string> {
  const contact = await prisma.contact.findUniqueOrThrow({
    where: { personId },
    include: { person: true },
  })
  return contactVersion(contact)
}

export async function storedProjectVersion(id: string): Promise<string> {
  return projectVersion(
    await prisma.project.findUniqueOrThrow({ where: { id }, include: { clientMeta: true } }),
  )
}

export async function storedCompanyVersion(id: string): Promise<string> {
  return companyVersion(await storedCompanyWithLegalEntity(id))
}

// Le temps qu'une écriture concurrente atteigne le verrou de ligne tenu par la transaction ouverte.
const LOCK_REACH_MS = 200

/**
 * Tient une écriture ouverte dans sa transaction : verrou de ligne pris, rien de committé. `resolveAfterCommit`
 * laisse l'écriture concurrente `pending` atteindre ce verrou, committe, puis rend son résultat.
 */
export async function holdWrite(write: (tx: Prisma.TransactionClient) => Promise<unknown>) {
  const written = Promise.withResolvers<undefined>()
  const hold = Promise.withResolvers<undefined>()
  const committed = prisma.$transaction(async (tx) => {
    await write(tx)
    written.resolve(undefined)
    await hold.promise
  })
  await written.promise

  return {
    async resolveAfterCommit<T>(pending: Promise<T>): Promise<T> {
      await new Promise((resolve) => setTimeout(resolve, LOCK_REACH_MS))
      hold.resolve(undefined)
      await committed
      return pending
    },
  }
}

// Remplace, dans une vraie transaction, un appel que les gardes rendent inatteignable sans course. Le spy est rendu à la fin du test même sans usage.
export function stubNextTransactionCall(
  model:
    | "person"
    | "contact"
    | "devProject"
    | "interview"
    | "prospectingAction"
    | "project"
    | "signal"
    | "tag"
    | "weeklyReview",
  method: "create" | "update" | "findUnique" | "delete",
  stub: () => Promise<unknown>,
): void {
  const transaction = prisma.$transaction.bind(prisma)
  const spy = vi.spyOn(prisma, "$transaction").mockImplementationOnce((work: TransactionWork) =>
    transaction((tx) =>
      work(
        new Proxy(tx, {
          get(target, property) {
            const value: unknown = Reflect.get(target, property)
            if (property !== model) return value
            return new Proxy(value as object, {
              get: (delegate, name): unknown =>
                name === method ? stub : Reflect.get(delegate, name),
            })
          },
        }),
      ),
    ),
  )
  onTestFinished(() => {
    spy.mockRestore()
  })
}

// Rejoue au point d'écriture une violation d'unicité ou de clé étrangère que les gardes rendent inatteignable sans course.
export function rejectNextTransactionWrite(
  model:
    | "person"
    | "contact"
    | "interview"
    | "prospectingAction"
    | "signal"
    | "weeklyReview"
    | "devProject",
  error: unknown,
  method: "create" | "update" = "create",
): void {
  // Erreur Prisma simulée : un objet à la forme de la réelle, pas une Error.
  // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
  stubNextTransactionCall(model, method, () => Promise.reject(error))
}

export { prisma }
