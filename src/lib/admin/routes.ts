import type { Route } from "next"

import type {
  ActivityReportId,
  CompanyId,
  DevProjectId,
  EngagementNoteId,
  OpportunityId,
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

// Route Handler, pas une page : un `string` suffit à `<a href>`, que `typedRoutes` ne type pas.
export const activityReportPdfPath = (id: ActivityReportId): string =>
  `/admin/api/activity-reports/${id}/pdf`
