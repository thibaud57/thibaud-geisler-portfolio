import { type AppToolVerb, appVerbOf } from "@/lib/mcp-domains"
import { keysOf } from "@/lib/keys-of"
import { countOf } from "@/lib/text"

import type { Step, ToolStep } from "./thread"
import { isBrowserTool } from "./tool-labels"

// L'ordre des clés est celui du résumé
const NATURE_NOUNS = {
  "record-read": ["fiche lue", "fiches lues"],
  "record-written": ["fiche écrite", "fiches écrites"],
  "record-deleted": ["fiche supprimée", "fiches supprimées"],
  "file-read": ["fichier lu", "fichiers lus"],
  "file-written": ["fichier modifié", "fichiers modifiés"],
  "file-search": ["recherche dans les fichiers", "recherches dans les fichiers"],
  command: ["commande", "commandes"],
  "web-search": ["recherche web", "recherches web"],
  "page-read": ["page lue", "pages lues"],
  browser: ["action dans le navigateur", "actions dans le navigateur"],
  agent: ["agent", "agents"],
  other: ["étape", "étapes"],
} as const

export type StepNature = keyof typeof NATURE_NOUNS

const TOOL_NATURES: ReadonlyMap<string, StepNature> = new Map(
  Object.entries({
    Read: "file-read",
    Edit: "file-written",
    Write: "file-written",
    NotebookEdit: "file-written",
    Grep: "file-search",
    Glob: "file-search",
    Bash: "command",
    WebSearch: "web-search",
    mcp__jina__search_web: "web-search",
    WebFetch: "page-read",
    mcp__jina__read_url: "page-read",
  } as const),
)

const VERB_NATURES: Record<AppToolVerb, StepNature> = {
  search: "other",
  fetch: "record-read",
  query: "other",
  create: "record-written",
  update: "record-written",
  delete: "record-deleted",
  upload: "record-written",
}

const toolNature = (name: string): StepNature => {
  if (isBrowserTool(name)) return "browser"

  const verb = appVerbOf(name)

  return verb === null ? (TOOL_NATURES.get(name) ?? "other") : VERB_NATURES[verb]
}

export const natureOf = (step: Step): StepNature =>
  step.kind === "agent" ? "agent" : toolNature(step.toolName)

/** L'appel supprime une fiche, d'après son verbe ou l'écriture qu'il a annoncée. */
export const isDeletion = (step: ToolStep): boolean =>
  step.written === "deleted" || natureOf(step) === "record-deleted"

const succeededParts = (steps: readonly Step[]): readonly string[] => {
  const natures = steps.map(natureOf)

  return keysOf(NATURE_NOUNS).flatMap((nature) => {
    const count = natures.filter((other) => other === nature).length
    const [singular, plural] = NATURE_NOUNS[nature]

    return count === 0 ? [] : [`${count} ${count > 1 ? plural : singular}`]
  })
}

// Rien ne prouve l'effet d'une étape en échec ou arrêtée : elle se compte hors de sa nature.
// Sans étape réussie, le premier compte porte le nom
const setAsideParts = (steps: readonly Step[], isAlone: boolean): readonly string[] => {
  const failed = steps.filter((step) => step.state === "error").length
  const stopped = steps.filter((step) => step.state === "stopped").length

  return [
    { count: failed, label: "en échec" },
    { count: stopped, label: stopped > 1 ? "arrêtées" : "arrêtée" },
  ]
    .filter(({ count }) => count > 0)
    .map(({ count, label }, index) =>
      isAlone && index === 0 ? `${countOf(count, "étape")} ${label}` : `${count} ${label}`,
    )
}

/** Titre d'un groupe replié, sur des étapes finies et visibles seules, l'appelant écartant les autres ; une étape seule garde sa ligne. */
export const summaryOf = (steps: readonly Step[]): string | null => {
  if (steps.length < 2) return null

  const succeeded = steps.filter((step) => step.state === "done")

  return [...succeededParts(succeeded), ...setAsideParts(steps, succeeded.length === 0)].join(", ")
}
