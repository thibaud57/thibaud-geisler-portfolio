export interface RecordType {
  readonly label: string
  readonly gender: "f" | "m"
}

const RECORD_TYPE_TABLE = {
  company: { label: "entreprise", gender: "f" },
  lead: { label: "lead", gender: "m" },
  contact: { label: "contact", gender: "m" },
  opportunity: { label: "opportunité", gender: "f" },
  "engagement-journal": { label: "journal d'expérience", gender: "m" },
  "engagement-note": { label: "note", gender: "f" },
  interview: { label: "entretien", gender: "m" },
  "prospecting-action": { label: "action", gender: "f" },
  signal: { label: "signal", gender: "m" },
  "weekly-review": { label: "revue hebdo", gender: "f" },
  "sourcing-candidate": { label: "candidat", gender: "m" },
  mission: { label: "mission", gender: "f" },
  phase: { label: "phase", gender: "f" },
  "contract-document": { label: "pièce contractuelle", gender: "f" },
  "activity-report": { label: "CRA", gender: "m" },
  workstream: { label: "chantier", gender: "m" },
  "workstream-epic": { label: "epic", gender: "m" },
  "workstream-task": { label: "tâche", gender: "f" },
  "workstream-open-point": { label: "point ouvert", gender: "m" },
  "workstream-note": { label: "note", gender: "f" },
  project: { label: "projet", gender: "m" },
  tag: { label: "tag", gender: "m" },
  invoice: { label: "facture", gender: "f" },
  purchase: { label: "achat", gender: "m" },
  "accounting-rate": { label: "taux", gender: "m" },
  "urssaf-declaration": { label: "déclaration URSSAF", gender: "f" },
  "vat-declaration": { label: "déclaration TVA", gender: "f" },
  expense: { label: "dépense", gender: "f" },
  loan: { label: "prêt", gender: "m" },
  "loan-phase": { label: "phase", gender: "f" },
  "loan-balance": { label: "restant dû", gender: "m" },
  "loan-document": { label: "document", gender: "m" },
  placement: { label: "placement", gender: "m" },
  "placement-statement": { label: "relevé", gender: "m" },
  "bank-account": { label: "compte", gender: "m" },
  "forecast-scenario": { label: "scénario", gender: "m" },
  "dev-card": { label: "carte", gender: "f" },
  "dev-project": { label: "projet de développement", gender: "m" },
} as const satisfies Record<string, RecordType>

/** Entité du registre MCP : chaque table qui doit les couvrir toutes s'en type. */
export type RecordEntity = keyof typeof RECORD_TYPE_TABLE

/** Nom français de chaque entité du registre MCP, lu côté client. */
const RECORD_TYPES: ReadonlyMap<string, RecordType> = new Map(Object.entries(RECORD_TYPE_TABLE))

const UNKNOWN_RECORD_TYPE: RecordType = { label: "fiche", gender: "f" }

export const recordTypeOf = (entity: string): RecordType =>
  RECORD_TYPES.get(entity) ?? UNKNOWN_RECORD_TYPE
