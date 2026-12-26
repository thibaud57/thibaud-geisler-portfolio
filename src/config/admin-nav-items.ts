import type { Route } from "next"
import type { ComponentType } from "react"
import {
  Building2,
  CalendarClock,
  ChartLine,
  Coins,
  Columns3,
  FilePenLine,
  Folder,
  FolderKanban,
  Handshake,
  History,
  House,
  ImageIcon,
  Landmark,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  Tags,
  User,
  UserPlus,
} from "lucide-react"

import {
  ADMIN_BILLING_PATH,
  ADMIN_BILLING_VIEW_PATHS,
  ADMIN_BUDGET_PATH,
  ADMIN_BUDGET_VIEW_PATHS,
  ADMIN_CONTACTS_PATH,
  ADMIN_DECLARATIONS_PATH,
  ADMIN_DECLARATIONS_URSSAF_PATH,
  ADMIN_DECLARATIONS_VAT_PATH,
  ADMIN_DEV_AUDITS_PATH,
  ADMIN_DEV_BOARD_PATH,
  ADMIN_DEV_CARDS_PATH,
  ADMIN_DEV_FINDINGS_PATH,
  ADMIN_DEV_PROJECTS_PATH,
  ADMIN_DEV_SPECS_PATH,
  ADMIN_FORECAST_PATH,
  ADMIN_HISTORY_PATH,
  ADMIN_INTERVIEWS_PATH,
  ADMIN_LOANS_PATH,
  ADMIN_OPPORTUNITIES_PATH,
  ADMIN_PLACEMENT_VIEW_PATHS,
  ADMIN_PLACEMENTS_PATH,
  ADMIN_PURCHASES_PATH,
  ADMIN_SOURCING_PATH,
  ADMIN_TREASURY_PATH,
  ADMIN_WEEKLY_REVIEWS_PATH,
  devProjectPagePath,
  missionPagePath,
  missionReportsPath,
} from "@/lib/admin/routes"
import {
  BillingIcon,
  LinkedinIcon,
  LoanIcon,
  PlacementIcon,
  PurchaseIcon,
  TreasuryIcon,
} from "@/lib/icons"
import type { MissionCompany } from "@/lib/missions/missions"
import type { ActiveDevProject } from "@/server/queries/dev-projects"

// LinkedinIcon (src/lib/icons.tsx) n'est pas un LucideIcon (Simple Icons a retiré ce logo) : type
// large pour accepter aussi bien les icônes Lucide que ce composant SVG maison.
type NavIcon = ComponentType<{ className?: string }>

export interface AdminNavSubItem {
  label: string
  href?: Route
}

export interface AdminNavItem {
  label: string
  icon: NavIcon
  href?: Route
  subItems?: readonly AdminNavSubItem[]
  // Sous-entrées lues en base : la barre les pose à la place de `subItems`.
  devProjects?: true
}

// Le groupe « Suivi mission » n'a pas d'items statiques avant ses `footerItems` : une entrée par client actif, lue en base, puis les entrées fixes.
export type AdminNavGroup =
  | { label?: string; items: readonly AdminNavItem[] }
  | { label: string; missionClients: true; footerItems: readonly AdminNavItem[] }

export interface MissionNavItem {
  label: string
  logoFilename: string | null
  href: Route
  subItems: readonly AdminNavSubItem[]
}

export const MISSION_NAV_LABEL = "Suivi mission"
export const NO_ACTIVE_CLIENT_LABEL = "Aucun client actif"

export const ADMIN_NAV_GROUPS: readonly AdminNavGroup[] = [
  { items: [{ label: "Accueil", icon: House, href: "/admin" }] },
  {
    label: "Portfolio",
    items: [
      {
        label: "Projets",
        icon: FolderKanban,
        href: "/admin/projets",
        subItems: [
          { label: "Clients", href: "/admin/projets/client" },
          { label: "Perso", href: "/admin/projets/perso" },
          { label: "Tous", href: "/admin/projets" },
        ],
      },
      { label: "Tags", icon: Tags, href: "/admin/tags" },
      { label: "Assets", icon: ImageIcon, href: "/admin/assets" },
    ],
  },
  {
    label: "Documents",
    items: [
      { label: "Bibliothèque", icon: Folder },
      { label: "Recherche", icon: Search },
    ],
  },
  {
    label: "CRM",
    items: [
      {
        label: "Entreprises",
        icon: Building2,
        href: "/admin/entreprises",
        subItems: [
          { label: "Travaillées", href: "/admin/entreprises/travaillees" },
          { label: "Recrutement", href: "/admin/entreprises/recrutement" },
          { label: "Prospects", href: "/admin/entreprises/prospects" },
          { label: "Toutes", href: "/admin/entreprises" },
        ],
      },
      {
        label: "Leads",
        icon: UserPlus,
        href: "/admin/leads",
        subItems: [
          { label: "En cours", href: "/admin/leads/en-cours" },
          { label: "Chauds", href: "/admin/leads/chauds" },
          { label: "À qualifier", href: "/admin/leads/a-qualifier" },
          { label: "Stand-by", href: "/admin/leads/stand-by" },
          { label: "Sourcing", href: ADMIN_SOURCING_PATH },
          { label: "Tous", href: "/admin/leads" },
        ],
      },
      {
        label: "Actions prospection",
        icon: Send,
        href: "/admin/actions-prospection",
        subItems: [
          { label: "Pipeline", href: "/admin/actions-prospection/pipeline" },
          { label: "À faire", href: "/admin/actions-prospection/a-faire" },
          { label: "Connexions", href: "/admin/actions-prospection/connexions" },
          { label: "Discussions", href: "/admin/actions-prospection/discussions" },
          { label: "Candidatures", href: "/admin/actions-prospection/candidatures" },
          { label: "Calendrier", href: "/admin/actions-prospection/calendrier" },
          { label: "Journal", href: "/admin/actions-prospection" },
        ],
      },
      {
        label: "Revues hebdo",
        icon: CalendarClock,
        href: ADMIN_WEEKLY_REVIEWS_PATH,
        subItems: [
          { label: "Revue", href: "/admin/revues-hebdo/revue" },
          { label: "Calendrier", href: "/admin/revues-hebdo/calendrier" },
          { label: "Journal", href: ADMIN_WEEKLY_REVIEWS_PATH },
        ],
      },
      {
        label: "Opportunités",
        icon: Handshake,
        href: ADMIN_OPPORTUNITIES_PATH,
        subItems: [
          { label: "En cours", href: "/admin/opportunites/en-cours" },
          { label: "Acceptées", href: "/admin/opportunites/acceptees" },
          { label: "Toutes", href: ADMIN_OPPORTUNITIES_PATH },
        ],
      },
      {
        label: "Entretiens",
        icon: MessageCircle,
        href: ADMIN_INTERVIEWS_PATH,
        subItems: [
          { label: "À venir", href: "/admin/entretiens/a-venir" },
          { label: "Journal", href: ADMIN_INTERVIEWS_PATH },
        ],
      },
      { label: "Contacts", icon: User, href: ADMIN_CONTACTS_PATH },
    ],
  },
  {
    label: "Contenu",
    items: [{ label: "Publications", icon: LinkedinIcon }],
  },
  {
    label: MISSION_NAV_LABEL,
    missionClients: true,
    footerItems: [{ label: "Historique", icon: History, href: ADMIN_HISTORY_PATH }],
  },
  {
    label: "Comptabilité",
    items: [
      {
        label: "Facturation",
        icon: BillingIcon,
        href: ADMIN_BILLING_PATH,
        subItems: [
          { label: "Clients actifs", href: ADMIN_BILLING_VIEW_PATHS["clients-actifs"] },
          { label: "Année", href: ADMIN_BILLING_VIEW_PATHS.annee },
          { label: "En attente", href: ADMIN_BILLING_VIEW_PATHS["en-attente"] },
          { label: "Journal", href: ADMIN_BILLING_VIEW_PATHS.all },
        ],
      },
      { label: "Achats", icon: PurchaseIcon, href: ADMIN_PURCHASES_PATH },
      {
        label: "Déclarations",
        icon: Landmark,
        href: ADMIN_DECLARATIONS_PATH,
        subItems: [
          { label: "URSSAF", href: ADMIN_DECLARATIONS_URSSAF_PATH },
          { label: "TVA", href: ADMIN_DECLARATIONS_VAT_PATH },
        ],
      },
    ],
  },
  {
    label: "Finances",
    items: [
      { label: "Trésorerie", icon: TreasuryIcon, href: ADMIN_TREASURY_PATH },
      { label: "Prévisionnel", icon: ChartLine, href: ADMIN_FORECAST_PATH },
      {
        label: "Budget",
        icon: Coins,
        href: ADMIN_BUDGET_PATH,
        subItems: [
          { label: "Tout", href: ADMIN_BUDGET_VIEW_PATHS.all },
          { label: "Perso", href: ADMIN_BUDGET_VIEW_PATHS.perso },
          { label: "Pro", href: ADMIN_BUDGET_VIEW_PATHS.pro },
          { label: "Prêts", href: ADMIN_BUDGET_VIEW_PATHS.prets },
          { label: "Versements", href: ADMIN_BUDGET_VIEW_PATHS.versements },
        ],
      },
      { label: "Dettes", icon: LoanIcon, href: ADMIN_LOANS_PATH },
      {
        label: "Investissement",
        icon: PlacementIcon,
        href: ADMIN_PLACEMENTS_PATH,
        subItems: [
          { label: "Placements", href: ADMIN_PLACEMENT_VIEW_PATHS.placements },
          { label: "Par année", href: ADMIN_PLACEMENT_VIEW_PATHS.annees },
        ],
      },
    ],
  },
  {
    label: "Dev",
    items: [
      { label: "Projets", icon: FolderKanban, href: ADMIN_DEV_PROJECTS_PATH, devProjects: true },
      { label: "Specs & docs", icon: FilePenLine, href: ADMIN_DEV_SPECS_PATH },
      {
        label: "Kanban",
        icon: Columns3,
        href: ADMIN_DEV_CARDS_PATH,
        subItems: [
          { label: "Board", href: ADMIN_DEV_BOARD_PATH },
          { label: "Journal", href: ADMIN_DEV_CARDS_PATH },
        ],
      },
      {
        label: "Audits",
        icon: ShieldCheck,
        href: ADMIN_DEV_AUDITS_PATH,
        subItems: [
          { label: "Constats", href: ADMIN_DEV_FINDINGS_PATH },
          { label: "Audits", href: ADMIN_DEV_AUDITS_PATH },
        ],
      },
    ],
  },
]

export function missionNavItems(clients: readonly MissionCompany[]): MissionNavItem[] {
  return clients.map(({ id, name, logoFilename }) => ({
    label: name,
    logoFilename,
    href: missionPagePath(id),
    subItems: [
      { label: "Mission", href: missionPagePath(id) },
      { label: "CRA", href: missionReportsPath(id) },
    ],
  }))
}

export function devProjectNavItems(
  projects: readonly ActiveDevProject[],
): readonly AdminNavSubItem[] {
  return [
    { label: "Tous", href: ADMIN_DEV_PROJECTS_PATH },
    ...projects.map(({ id, name }) => ({ label: name, href: devProjectPagePath(id) })),
  ]
}

// La première sous-entrée est la vue d'arrivée : la racine reste la vue complète, seule cible des liens ?detail=.
export function entryHref({
  href,
  subItems,
}: Pick<AdminNavItem, "subItems"> & { href: Route }): Route {
  return subItems?.[0]?.href ?? href
}

export function isAdminNavItemActive(pathname: string, href: string) {
  // "/admin" (Accueil) est un préfixe de toute route admin : un match préfixe l'allumerait partout.
  if (href === "/admin") return pathname === href
  return pathname === href || pathname.startsWith(`${href}/`)
}
