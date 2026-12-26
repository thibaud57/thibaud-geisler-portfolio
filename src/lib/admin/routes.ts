import type { Route } from "next"

import { detailHref } from "@/lib/admin/detail-links"
import type { InvoiceView } from "@/lib/comptabilite/invoice-views"
import type { PeriodKey } from "@/lib/comptabilite/period-ids"
import type { BudgetView } from "@/lib/finances/budget-views"
import type { PlacementView } from "@/lib/finances/placement-views"
import type {
  ActivityReportId,
  BankAccountId,
  CompanyId,
  DevAuditId,
  DevProjectId,
  DevSpecSessionId,
  EngagementNoteId,
  ExpenseId,
  InvoiceId,
  LoanId,
  OpportunityId,
  PlacementId,
  PurchaseId,
} from "@/lib/ids"

export const ADMIN_ROOT = "/admin"
export const ADMIN_LOGIN_PATH = "/admin/login"
export const ADMIN_LEADS_PATH = "/admin/leads"
export const ADMIN_SOURCING_PATH = "/admin/leads/sourcing"
export const ADMIN_CONTACTS_PATH = "/admin/contacts"
export const ADMIN_PROSPECTING_ACTIONS_PATH = "/admin/actions-prospection"
export const ADMIN_COMPANIES_PATH = "/admin/entreprises"
export const ADMIN_OPPORTUNITIES_PATH = "/admin/opportunites"
export const ADMIN_INTERVIEWS_PATH = "/admin/entretiens"
export const ADMIN_PROJECTS_PATH = "/admin/projets"
export const ADMIN_WEEKLY_REVIEWS_PATH = "/admin/revues-hebdo"
export const ADMIN_ASSETS_PATH = "/admin/assets"
export const ADMIN_TAGS_PATH = "/admin/tags"
export const ADMIN_API_KEYS_PATH = "/admin/cles-api"
export const ADMIN_CONVERSATIONS_PATH = "/admin/conversations"
export const ADMIN_MISSIONS_PATH = "/admin/missions"
export const ADMIN_HISTORY_PATH = "/admin/historique"
export const ADMIN_DEV_PROJECTS_PATH = "/admin/dev/projets"
export const ADMIN_DEV_PROJECT_NEW_PATH = "/admin/dev/projets/nouveau"
export const ADMIN_DEV_CARDS_PATH = "/admin/dev/kanban"
export const ADMIN_DEV_BOARD_PATH = "/admin/dev/kanban/board"
export const ADMIN_DEV_AUDITS_PATH = "/admin/dev/audits"
export const ADMIN_DEV_FINDINGS_PATH = `${ADMIN_DEV_AUDITS_PATH}/constats`
export const ADMIN_DEV_SPECS_PATH = "/admin/dev/specs"
export const ADMIN_BILLING_PATH = "/admin/facturation"
export const ADMIN_ACCOUNTING_RATES_PATH = `${ADMIN_BILLING_PATH}/taux`
export const ADMIN_DECLARATIONS_PATH = "/admin/declarations"
export const ADMIN_DECLARATIONS_URSSAF_PATH = `${ADMIN_DECLARATIONS_PATH}/urssaf`
export const ADMIN_DECLARATIONS_VAT_PATH = `${ADMIN_DECLARATIONS_PATH}/tva`
export const ADMIN_PURCHASES_PATH = "/admin/achats"
export const ADMIN_TREASURY_PATH = "/admin/tresorerie"
export const ADMIN_BUDGET_PATH = "/admin/budget"
export const ADMIN_LOANS_PATH = "/admin/dettes"
export const ADMIN_PLACEMENTS_PATH = "/admin/investissement"
export const ADMIN_FORECAST_PATH = "/admin/previsionnel"

export const ADMIN_BILLING_VIEW_PATHS: Record<InvoiceView, Route> = {
  "clients-actifs": `${ADMIN_BILLING_PATH}/clients-actifs`,
  annee: `${ADMIN_BILLING_PATH}/annee`,
  "en-attente": `${ADMIN_BILLING_PATH}/en-attente`,
  all: ADMIN_BILLING_PATH,
}

export const ADMIN_BUDGET_VIEW_PATHS: Record<BudgetView, Route> = {
  all: ADMIN_BUDGET_PATH,
  perso: `${ADMIN_BUDGET_PATH}/perso`,
  pro: `${ADMIN_BUDGET_PATH}/pro`,
  prets: `${ADMIN_BUDGET_PATH}/prets`,
  versements: `${ADMIN_BUDGET_PATH}/versements`,
}

export const ADMIN_PLACEMENT_VIEW_PATHS: Record<PlacementView, Route> = {
  placements: ADMIN_PLACEMENTS_PATH,
  annees: `${ADMIN_PLACEMENTS_PATH}/annees`,
}

// Le détail d'une facture ne s'ouvre que sur le Journal, qui les porte toutes.
export const invoiceDetailHref = (id: InvoiceId) => detailHref(ADMIN_BILLING_PATH, id)
export const purchaseDetailHref = (id: PurchaseId) => detailHref(ADMIN_PURCHASES_PATH, id)
export const vatPeriodDetailHref = (id: PeriodKey) => detailHref(ADMIN_DECLARATIONS_VAT_PATH, id)
export const bankAccountDetailHref = (id: BankAccountId) => detailHref(ADMIN_TREASURY_PATH, id)
export const expenseDetailHref = (id: ExpenseId) => detailHref(ADMIN_BUDGET_PATH, id)
export const loanDetailHref = (id: LoanId) => detailHref(ADMIN_LOANS_PATH, id)
export const placementDetailHref = (id: PlacementId) => detailHref(ADMIN_PLACEMENTS_PATH, id)

export function isAdminPath(pathname: string): boolean {
  return pathname === ADMIN_ROOT || pathname.startsWith(`${ADMIN_ROOT}/`)
}

export function requiresSession(pathname: string): boolean {
  return isAdminPath(pathname) && pathname !== ADMIN_LOGIN_PATH
}

// Le cast reste : typedRoutes (SafeSlug) refuse un segment dynamique qui pourrait contenir « / » ou « ? », donc la page et son `?mission=`.
export function missionPagePath(companyId: CompanyId, opportunityId?: OpportunityId): Route {
  const path = `${ADMIN_MISSIONS_PATH}/${companyId}`
  return (opportunityId ? `${path}?mission=${opportunityId}` : path) as Route
}

export function missionReportsPath(companyId: CompanyId, opportunityId?: OpportunityId): Route {
  const path = `${ADMIN_MISSIONS_PATH}/${companyId}/cra`
  return (opportunityId ? `${path}?mission=${opportunityId}` : path) as Route
}

// Le cast reste : typedRoutes (SafeSlug) refuse un segment dynamique qui pourrait contenir « / » ou « ? ».
export const engagementPagePath = (id: OpportunityId): Route =>
  `${ADMIN_HISTORY_PATH}/${id}` as Route

export const engagementNotePath = (id: EngagementNoteId): Route =>
  `${ADMIN_HISTORY_PATH}/note/${id}` as Route

export const devProjectPagePath = (id: DevProjectId): Route =>
  `${ADMIN_DEV_PROJECTS_PATH}/${id}` as Route

export const devAuditPagePath = (id: DevAuditId): Route => `${ADMIN_DEV_AUDITS_PATH}/${id}` as Route

export const devSpecSessionPath = (id: DevSpecSessionId): Route =>
  `${ADMIN_DEV_SPECS_PATH}/${id}` as Route

export const PROJECT_FILTER_PARAM = "projet"

const projectListPath = (path: string, projectId: DevProjectId): Route =>
  `${path}?${PROJECT_FILTER_PARAM}=${projectId}` as Route

export const devSpecSessionsPath = (projectId: DevProjectId): Route =>
  projectListPath(ADMIN_DEV_SPECS_PATH, projectId)

export const devAuditsPath = (projectId: DevProjectId): Route =>
  projectListPath(ADMIN_DEV_AUDITS_PATH, projectId)

// Route Handler, pas une page : un `string` suffit à `<a href>`, que `typedRoutes` ne type pas.
export const activityReportPdfPath = (id: ActivityReportId): string =>
  `/admin/api/activity-reports/${id}/pdf`

export const devProjectFeaturesPath = (id: DevProjectId): string =>
  `/admin/api/dev/projects/${id}/features`
