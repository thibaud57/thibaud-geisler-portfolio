import {
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarRange,
  ChartLine,
  CircleX,
  Coins,
  Columns3,
  FilePen,
  FileText,
  FileX,
  FolderKanban,
  Globe,
  Handshake,
  History,
  Inbox,
  Landmark,
  ListTodo,
  Mail,
  MessageCircle,
  MousePointerClick,
  Percent,
  Search,
  Send,
  Sparkles,
  StickyNote,
  Tags,
  Terminal,
  User,
  UserPlus,
  Wrench,
} from "lucide-react"

import type { RecordEntity } from "@/lib/admin/record-types"
import { isDeletion } from "@/lib/agent-jobs/step-summary"
import type { ToolStep } from "@/lib/agent-jobs/thread"
import { isBrowserTool, isGmailTool } from "@/lib/agent-jobs/tool-labels"
import {
  BillingIcon,
  type IconComponent,
  LoanIcon,
  PlacementIcon,
  PurchaseIcon,
  TreasuryIcon,
} from "@/lib/icons"
import { OPEN_POINT_ICON } from "@/lib/missions/workstreams"
import { assertNever } from "@/lib/assert-never"
import { type AppToolVerb, appVerbOf, type McpDomain, parseAppTool } from "@/lib/mcp-domains"

/** Glyphe de l'entrée de menu du domaine. */
const DOMAIN_TOOL_ICONS: Record<McpDomain, IconComponent> = {
  crm: Building2,
  portfolio: FolderKanban,
  missions: Briefcase,
  dev: Columns3,
  comptabilite: BillingIcon,
  finances: TreasuryIcon,
}

// Glyphe que l'app donne déjà à la notion (menu, écrans) ; `null` : elle n'en a pas, celui du domaine reste
const RECORD_ICONS: ReadonlyMap<string, IconComponent | null> = new Map(
  Object.entries({
    company: Building2,
    lead: UserPlus,
    contact: User,
    opportunity: Handshake,
    "engagement-journal": History,
    "engagement-note": StickyNote,
    interview: MessageCircle,
    "prospecting-action": Send,
    signal: null,
    "weekly-review": CalendarClock,
    "sourcing-candidate": Inbox,
    mission: Briefcase,
    phase: CalendarRange,
    "contract-document": FileText,
    "activity-report": CalendarCheck,
    workstream: ListTodo,
    "workstream-epic": null,
    "workstream-task": null,
    "workstream-open-point": OPEN_POINT_ICON,
    "workstream-note": StickyNote,
    project: FolderKanban,
    tag: Tags,
    invoice: BillingIcon,
    purchase: PurchaseIcon,
    "accounting-rate": Percent,
    "urssaf-declaration": Landmark,
    "vat-declaration": Landmark,
    expense: Coins,
    loan: LoanIcon,
    "loan-phase": null,
    "loan-balance": CalendarCheck,
    "loan-document": FileText,
    placement: PlacementIcon,
    "placement-statement": CalendarCheck,
    "bank-account": TreasuryIcon,
    "forecast-scenario": ChartLine,
    "dev-card": Columns3,
    "dev-project": FolderKanban,
  } as const satisfies Record<RecordEntity, IconComponent | null>),
)

const TOOL_ICONS: ReadonlyMap<string, IconComponent> = new Map(
  Object.entries({
    mcp__jina__search_web: Globe,
    mcp__jina__read_url: Globe,
    WebSearch: Globe,
    WebFetch: Globe,
    Read: FileText,
    Edit: FilePen,
    Write: FilePen,
    NotebookEdit: FilePen,
    Grep: Search,
    Glob: Search,
    Bash: Terminal,
    Skill: Sparkles,
  } as const satisfies Record<string, IconComponent>),
)

const verbIcon = (verb: AppToolVerb, domain: McpDomain): IconComponent => {
  switch (verb) {
    case "search":
    case "query":
      return Search
    case "fetch":
    case "create":
    case "update":
    case "delete":
    case "upload":
      return DOMAIN_TOOL_ICONS[domain]
    default:
      return assertNever(verb)
  }
}

const appToolIcon = (name: string): IconComponent | undefined => {
  const tool = parseAppTool(name)
  if (tool === null) return undefined

  const verb = appVerbOf(name)

  return verb === null ? DOMAIN_TOOL_ICONS[tool.domain] : verbIcon(verb, tool.domain)
}

const familyIcon = (name: string): IconComponent | undefined => {
  if (isBrowserTool(name)) return MousePointerClick

  return isGmailTool(name) ? Mail : undefined
}

export const toolIcon = (name: string): IconComponent =>
  TOOL_ICONS.get(name) ?? familyIcon(name) ?? appToolIcon(name) ?? Wrench

// Une liste ou une recherche vise un type, pas une fiche
const recordIcon = ({ toolName, target }: ToolStep): IconComponent | null => {
  if (target?.kind !== "entity") return null
  const verb = appVerbOf(toolName)

  return verb === "search" || verb === "query" ? null : (RECORD_ICONS.get(target.entity) ?? null)
}

export const toolStepIcon = (step: ToolStep): IconComponent => {
  if (step.state === "error") return CircleX
  if (step.state === "done" && isDeletion(step)) return FileX

  return recordIcon(step) ?? toolIcon(step.toolName)
}
