import {
  ADMIN_BILLING_PATH,
  ADMIN_BUDGET_PATH,
  ADMIN_COMPANIES_PATH,
  ADMIN_CONTACTS_PATH,
  ADMIN_DECLARATIONS_URSSAF_PATH,
  ADMIN_DECLARATIONS_VAT_PATH,
  ADMIN_INTERVIEWS_PATH,
  ADMIN_LEADS_PATH,
  ADMIN_LOANS_PATH,
  ADMIN_MISSIONS_PATH,
  ADMIN_OPPORTUNITIES_PATH,
  ADMIN_PLACEMENTS_PATH,
  ADMIN_PROSPECTING_ACTIONS_PATH,
  ADMIN_PURCHASES_PATH,
  ADMIN_SOURCING_PATH,
  ADMIN_TREASURY_PATH,
  ADMIN_WEEKLY_REVIEWS_PATH,
} from "@/lib/admin/routes"
import { adminPageTitleOf } from "@/lib/admin/page-title"
import type { AssistantEntity, AssistantMessage } from "@/lib/schemas/assistant"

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
  { path: ADMIN_BILLING_PATH, entity: "invoice" },
  { path: ADMIN_PURCHASES_PATH, entity: "purchase" },
  { path: ADMIN_DECLARATIONS_URSSAF_PATH, entity: "urssaf-declaration" },
  { path: ADMIN_DECLARATIONS_VAT_PATH, entity: "vat-declaration" },
  { path: ADMIN_BUDGET_PATH, entity: "expense" },
  { path: ADMIN_LOANS_PATH, entity: "loan" },
  { path: ADMIN_PLACEMENTS_PATH, entity: "placement" },
  { path: ADMIN_TREASURY_PATH, entity: "bank-account" },
] as const

// Le préfixe le plus long l'emporte : le sourcing est sous /admin/leads mais décrit des candidats.
const ENTITY_PATHS_LONGEST_FIRST = ENTITY_PATHS.toSorted((a, b) => b.path.length - a.path.length)

function entityOf(pathname: string): string | undefined {
  return ENTITY_PATHS_LONGEST_FIRST.find(
    ({ path }) => pathname === path || pathname.startsWith(`${path}/`),
  )?.entity
}

const recordPart = (entity: string | undefined, id: string | null): string =>
  entity === undefined || id === null ? "" : `, fiche ${entity} ${id}`

// La fiche que la page présente, puis la vue détail ouverte en dernier. L'entité publiée prime : une page de mission
// montre plusieurs sortes de fiches, le chemin n'en nomme qu'une.
export function pageContextLine(page: {
  pathname: string
  detailId: string | null
  detailEntity?: AssistantEntity | undefined
  pageRecord: AssistantMessage["pageRecord"]
}): string {
  const line = `Page ouverte dans l'admin : ${adminPageTitleOf(page.pathname)} (${page.pathname})`
  const pagePart = recordPart(page.pageRecord?.entity, page.pageRecord?.id ?? null)
  const detailPart = recordPart(page.detailEntity ?? entityOf(page.pathname), page.detailId)

  return `${line}${pagePart}${detailPart}`
}

export function messageForAgent(contextLine: string, text: string): string {
  return text === "" ? contextLine : `${contextLine}\n\n${text}`
}
