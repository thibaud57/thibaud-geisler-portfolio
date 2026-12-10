// Toutes les tables avec leur schéma : le reset par défaut les vide toutes.
const TABLE_SCHEMAS = {
  Project: "public",
  ClientMeta: "public",
  Company: "freelance",
  Tag: "public",
  ProjectTag: "public",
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
