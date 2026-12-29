// Toutes les tables avec leur schéma : le reset par défaut les vide toutes.
const TABLE_SCHEMAS = {
  Project: "public",
  ClientMeta: "public",
  Company: "freelance",
  Tag: "public",
  ProjectTag: "public",
  McpUploadTicket: "public",
  DataProcessing: "public",
  Publisher: "public",
  LegalEntity: "public",
  Address: "public",
  Person: "freelance",
  Lead: "freelance",
  Contact: "freelance",
  Opportunity: "freelance",
  Interview: "freelance",
  Signal: "freelance",
  SourcingCandidate: "freelance",
  ProspectingAction: "freelance",
  WeeklyReview: "freelance",
  CrmJobRun: "freelance",
  AssistantConversation: "freelance",
  AssistantTurn: "freelance",
  ContractDocument: "freelance",
  MissionPhase: "freelance",
  ActivityReport: "freelance",
  CompanyTool: "freelance",
  ActivityReportDocument: "freelance",
  Workstream: "freelance",
  WorkstreamEpic: "freelance",
  WorkstreamTask: "freelance",
  WorkstreamOpenPoint: "freelance",
  WorkstreamNote: "freelance",
  WorkstreamLink: "freelance",
  EngagementJournal: "freelance",
  EngagementNote: "freelance",
  DevProject: "dev_tracking",
  DevProjectPublicProject: "dev_tracking",
  DevCard: "dev_tracking",
  DevCardRun: "dev_tracking",
  DevPullRequest: "dev_tracking",
  DevAudit: "dev_tracking",
  DevFinding: "dev_tracking",
  DevIgnoredRun: "dev_tracking",
  DevSpecSession: "dev_tracking",
  DevSpecTurn: "dev_tracking",
  Invoice: "freelance",
  AccountingRate: "freelance",
  UrssafDeclaration: "freelance",
  VatDeclaration: "freelance",
  Purchase: "freelance",
  Expense: "finances",
  Loan: "finances",
  LoanPhase: "finances",
  LoanBalance: "finances",
  LoanDocument: "finances",
  Placement: "finances",
  PlacementStatement: "finances",
  BankAccount: "finances",
  ForecastAdjustment: "finances",
  ForecastScenario: "finances",
  session: "auth",
  account: "auth",
  verification: "auth",
  apikey: "auth",
  user: "auth",
} as const

export type TestTable = keyof typeof TABLE_SCHEMAS

// Non vide : `TRUNCATE TABLE` sans table est invalide.
export type NonEmptyTables = readonly [TestTable, ...TestTable[]]

// Object.keys perd le type, et TABLE_SCHEMAS n'est jamais vide.
export const ALL_TEST_TABLES = Object.keys(TABLE_SCHEMAS) as unknown as NonEmptyTables

// CASCADE vide aussi les tables liées par clé étrangère : lister une table suffit pour ses dépendantes.
export function truncateStatement(tables: NonEmptyTables): string {
  const qualified = tables.map((table) => `"${TABLE_SCHEMAS[table]}"."${table}"`)
  return `TRUNCATE TABLE ${qualified.join(", ")} RESTART IDENTITY CASCADE`
}

// Racines des tables du suivi de mission : CASCADE vide aussi les phases, CRA, outils, pièces et chantiers qui les référencent.
export const MISSION_TEST_TABLES: NonEmptyTables = ["Company", "Opportunity", "Person"]

// LegalEntity en plus : sa cascade vide Publisher puis AccountingRate. Les déclarations n'ont aucune clé étrangère.
export const ACCOUNTING_TEST_TABLES: NonEmptyTables = [
  ...MISSION_TEST_TABLES,
  "LegalEntity",
  "UrssafDeclaration",
  "VatDeclaration",
  "Purchase",
]

// Company en plus : une dépense, un prêt, un placement ou un compte s'y rattache.
export const FINANCE_TEST_TABLES: NonEmptyTables = [
  "Company",
  "Expense",
  "Loan",
  "Placement",
  "BankAccount",
  "ForecastAdjustment",
  "ForecastScenario",
]

// Le prévisionnel lit les missions, la comptabilité et ses deux tables.
export const FORECAST_TEST_TABLES: NonEmptyTables = [
  ...ACCOUNTING_TEST_TABLES,
  "ForecastAdjustment",
  "ForecastScenario",
]

// La trésorerie lit les finances et la comptabilité.
export const TREASURY_TEST_TABLES: NonEmptyTables = [
  ...ACCOUNTING_TEST_TABLES,
  ...FINANCE_TEST_TABLES,
]
