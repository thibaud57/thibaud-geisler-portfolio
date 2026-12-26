import type { EntityAction } from "@/generated/agent-os"
import type { StepTarget } from "@/lib/agent-os/run-events"
import { type RecordType, recordTypeOf } from "@/lib/admin/record-types"
import { assertNever } from "@/lib/assert-never"
import { type AppToolVerb, appVerbOf, type McpDomain, parseAppTool } from "@/lib/mcp-domains"
import { capitalize } from "@/lib/text"

import type { ToolStep } from "./thread"

const MCP_DOMAIN_PLACES: Record<McpDomain, string> = {
  crm: "le CRM",
  portfolio: "le portfolio",
  missions: "le suivi de mission",
  dev: "le suivi de développement",
  comptabilite: "la comptabilité",
  finances: "les finances",
}

const TOOL_LABELS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    mcp__crm__crm_fetch_company_logo: "Logo de l'entreprise",
    mcp__jina__search_web: "Recherche web",
    mcp__jina__read_url: "Lecture d'une page",
    WebSearch: "Recherche web",
    WebFetch: "Lecture d'une page",
    Grep: "Recherche dans les fichiers",
    Glob: "Recherche dans les fichiers",
    Read: "Lecture d'un fichier",
    Edit: "Écriture d'un fichier",
    Write: "Écriture d'un fichier",
    NotebookEdit: "Écriture d'un fichier",
    Bash: "Commande",
  } as const),
)

// Le nom du serveur Gmail varie selon qui le sert, ceux de ses outils non
const GMAIL_LABELS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    search_threads: "Recherche dans Gmail",
    get_thread: "Lecture d'un fil Gmail",
    unlabel_thread: "Retrait d'un libellé Gmail",
  } as const),
)

// Forme plugin : `mcp__plugin_<plugin>_<serveur>__<outil>`, un nom de plugin sans tiret bas
const MCP_TOOL_PATTERN = /^mcp__(?:plugin_[^_]+_)?(.+?)__(.+)$/

const parseMcpTool = (name: string): { server: string; tool: string } | null => {
  const [, server, tool] = MCP_TOOL_PATTERN.exec(name) ?? []

  return server !== undefined && tool !== undefined ? { server, tool } : null
}

export const isGmailTool = (name: string): boolean =>
  parseMcpTool(name)?.server.toLowerCase().includes("gmail") ?? false

export const isBrowserTool = (name: string): boolean => parseMcpTool(name)?.server === "playwright"

const familyLabel = (name: string): string | undefined => {
  if (isBrowserTool(name)) return "Navigateur"

  const mcp = parseMcpTool(name)

  return mcp !== null && isGmailTool(name) ? GMAIL_LABELS.get(mcp.tool) : undefined
}

const verbLabel = (verb: AppToolVerb, place: string): string => {
  switch (verb) {
    case "search":
      return `Recherche dans ${place}`
    case "fetch":
      return "Lecture d'une fiche"
    case "query":
      return "Liste de fiches"
    case "create":
    case "update":
      return `Écriture dans ${place}`
    case "delete":
      return `Suppression dans ${place}`
    case "upload":
      return `Dépôt dans ${place}`
    default:
      return assertNever(verb)
  }
}

const appLabel = (name: string): string | undefined => {
  const tool = parseAppTool(name)
  const verb = appVerbOf(name)

  return tool === null || verb === null
    ? undefined
    : verbLabel(verb, MCP_DOMAIN_PLACES[tool.domain])
}

const spaced = (value: string): string => value.replaceAll("_", " ")

const nameLabel = (name: string): string => {
  const mcp = parseMcpTool(name)

  return mcp === null ? name : `${capitalize(spaced(mcp.server))} · ${spaced(mcp.tool)}`
}

/** Libellé d'un outil sans cible ni libellé ; un outil inconnu se nomme d'après son nom. */
export const toolLabel = (name: string): string =>
  TOOL_LABELS.get(name) ?? familyLabel(name) ?? appLabel(name) ?? nameLabel(name)

/** Outils de la session qui ne font rien pour le propriétaire. */
export const isHiddenTool = (toolName: string): boolean => toolName === "ToolSearch"

type ToolAction = "read" | EntityAction

const VERB_ACTIONS: Record<AppToolVerb, ToolAction | null> = {
  search: null,
  fetch: "read",
  query: null,
  create: "created",
  update: "updated",
  delete: "deleted",
  upload: "updated",
}

const FILE_ACTIONS: ReadonlyMap<string, ToolAction> = new Map(
  Object.entries({
    Read: "read",
    Edit: "updated",
    Write: "updated",
    NotebookEdit: "updated",
  } as const),
)

const PARTICIPLES: Record<ToolAction, Record<RecordType["gender"], string>> = {
  read: { m: "lu", f: "lue" },
  created: { m: "créé", f: "créée" },
  updated: { m: "modifié", f: "modifiée" },
  deleted: { m: "supprimé", f: "supprimée" },
}

const verbAction = (name: string): ToolAction | null => {
  const verb = appVerbOf(name)

  return verb === null ? null : VERB_ACTIONS[verb]
}

interface StepTitle {
  readonly title: string
  readonly description: string | null
}

// Sans nom de fiche, le participe n'aurait rien à qualifier : le verbe reste en titre.
// Il affirme un fait : seule une étape `done` le porte
const recordTitle = (
  { toolName, written, state }: ToolStep,
  entity: string,
  recordLabel: string | null,
): StepTitle => {
  const { label, gender } = recordTypeOf(entity)
  if (recordLabel === null) return { title: toolLabel(toolName), description: label }

  const action = state === "done" ? (written ?? verbAction(toolName)) : null

  return {
    title: recordLabel,
    description: action === null ? label : `${label}, ${PARTICIPLES[action][gender]}`,
  }
}

const pathTitle = ({ toolName, state }: ToolStep, path: string): StepTitle => {
  const action = state === "done" ? FILE_ACTIONS.get(toolName) : undefined

  return { title: path, description: action === undefined ? null : PARTICIPLES[action].m }
}

const untargetedTitle = ({ toolName, label }: ToolStep): StepTitle =>
  label === null
    ? { title: toolLabel(toolName), description: null }
    : { title: label, description: toolName === "Skill" ? "skill" : null }

const targetTitle = (step: ToolStep, target: StepTarget, recordLabel: string | null): StepTitle => {
  switch (target.kind) {
    case "entity":
      return recordTitle(step, target.entity, recordLabel)
    case "path":
      return pathTitle(step, target.path)
    default:
      return assertNever(target)
  }
}

/** Ce que dit la ligne d'un appel : sa fiche, son fichier, son libellé, sinon son outil. */
export const stepTitle = (step: ToolStep, recordLabel: string | null): StepTitle =>
  step.target === null ? untargetedTitle(step) : targetTitle(step, step.target, recordLabel)
