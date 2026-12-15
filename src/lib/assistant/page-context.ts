import {
  ADMIN_COMPANIES_PATH,
  ADMIN_CONTACTS_PATH,
  ADMIN_INTERVIEWS_PATH,
  ADMIN_LEADS_PATH,
  ADMIN_MISSIONS_PATH,
  ADMIN_OPPORTUNITIES_PATH,
  ADMIN_PROSPECTING_ACTIONS_PATH,
  ADMIN_SOURCING_PATH,
  ADMIN_WEEKLY_REVIEWS_PATH,
} from "@/lib/admin/routes"
import { adminPageTitleOf } from "@/lib/admin/page-title"
import type { AssistantEntity } from "@/lib/schemas/assistant"

const ENTITY_PATHS = [
  { path: ADMIN_SOURCING_PATH, entity: "sourcing-candidate" },
  { path: ADMIN_LEADS_PATH, entity: "lead" },
  { path: ADMIN_COMPANIES_PATH, entity: "company" },
  { path: ADMIN_CONTACTS_PATH, entity: "contact" },
  { path: ADMIN_OPPORTUNITIES_PATH, entity: "opportunity" },
  { path: ADMIN_INTERVIEWS_PATH, entity: "interview" },
  { path: ADMIN_PROSPECTING_ACTIONS_PATH, entity: "prospecting-action" },
  { path: ADMIN_WEEKLY_REVIEWS_PATH, entity: "weekly-review" },
  { path: ADMIN_MISSIONS_PATH, entity: "mission" },
] as const

// Le préfixe le plus long l'emporte : le sourcing est sous /admin/leads mais décrit des candidats.
const ENTITY_PATHS_LONGEST_FIRST = ENTITY_PATHS.toSorted((a, b) => b.path.length - a.path.length)

function entityOf(pathname: string): string | undefined {
  return ENTITY_PATHS_LONGEST_FIRST.find(
    ({ path }) => pathname === path || pathname.startsWith(`${path}/`),
  )?.entity
}

// L'entité publiée par la fiche prime : une page de mission montre plusieurs sortes de fiches, le chemin n'en nomme qu'une.
export function pageContextLine(page: {
  pathname: string
  detailId: string | null
  detailEntity?: AssistantEntity | undefined
}): string {
  const line = `Page ouverte dans l'admin : ${adminPageTitleOf(page.pathname)} (${page.pathname})`
  const entity = page.detailId === null ? undefined : (page.detailEntity ?? entityOf(page.pathname))

  return entity === undefined ? line : `${line}, fiche ${entity} ${page.detailId}`
}

export function messageForAgent(contextLine: string, text: string): string {
  return text === "" ? contextLine : `${contextLine}\n\n${text}`
}
