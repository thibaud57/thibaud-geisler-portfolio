import type { EntityAction } from "@/generated/agent-os"
import type { RunEvent, StepTarget } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import { closeRunning, type RunTask } from "@/lib/dev/run-progress"
import { isOneOf } from "@/lib/is-one-of"
import { parseAppTool } from "@/lib/mcp-domains"
import type { CitedRecord, RecordRef } from "@/lib/schemas/record-labels"

import type { ThreadItem } from "./thread"
import { isHiddenTool } from "./tool-labels"

/** Une étape n'existe qu'une fois partie : les états d'une tâche, « à faire » en moins. */
export type StepState = Exclude<RunTask["state"], "pending">

/** Appel d'outil du fil ; `written` dit la fiche que son appel a écrite. */
export interface ToolStep {
  readonly kind: "tool"
  readonly callId: string
  readonly toolName: string
  readonly target: StepTarget | null
  readonly label: string | null
  readonly agentId: string | null
  readonly state: StepState
  readonly durationMs: number | null
  readonly written: EntityAction | null
}

/** Sous-agent, avec les appels qu'il a faits. */
export interface AgentStep {
  readonly kind: "agent"
  readonly id: string
  readonly label: string
  readonly state: StepState
  readonly durationMs: number | null
  readonly steps: readonly ToolStep[]
}

export type Step = ToolStep | AgentStep

type Items = readonly ThreadItem[]
type ToolEvent = Extract<RunEvent, { type: "tool" }>
type AgentEvent = Extract<RunEvent, { type: "agent" }>
type EntityEvent = Extract<RunEvent, { type: "entity" }>

const appendStep = (items: Items, step: Step): Items => {
  const last = items.at(-1)

  return last?.kind === "steps"
    ? [...items.slice(0, -1), { kind: "steps", steps: [...last.steps, step] }]
    : [...items, { kind: "steps", steps: [step] }]
}

// La liste d'origine quand rien n'y change : un objet inchangé est rendu tel quel
const keepUnchanged = <T>(list: readonly T[], next: readonly T[]): readonly T[] =>
  next.length === list.length && next.every((value, index) => value === list[index]) ? list : next

// Un bloc vidé de ses étapes disparaît du fil
const mapBlocks = (items: Items, map: (steps: readonly Step[]) => readonly Step[]): Items =>
  items.flatMap<ThreadItem>((item) => {
    if (item.kind !== "steps") return [item]

    const steps = keepUnchanged(item.steps, map(item.steps))
    if (steps.length === 0) return []
    return steps === item.steps ? [item] : [{ ...item, steps }]
  })

/**
 * Remplace la dernière étape pour laquelle `replace` rend une valeur, `null` sans elle. Depuis la fin : l'étape
 * visée est le plus souvent parmi les dernières, et seul son bloc est recopié.
 */
const replaceLastStep = (items: Items, replace: (step: Step) => Step | null): Items | null => {
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index]
    if (item?.kind !== "steps") continue
    for (let rank = item.steps.length - 1; rank >= 0; rank--) {
      const step = item.steps[rank]
      const next = step === undefined ? null : replace(step)
      if (next !== null) return items.with(index, { ...item, steps: item.steps.with(rank, next) })
    }
  }
  return null
}

// La même recherche, appels des sous-agents compris
const replaceLastToolStep = (
  items: Items,
  isSought: (step: ToolStep) => boolean,
  map: (step: ToolStep) => ToolStep,
): Items | null =>
  replaceLastStep(items, (step) => {
    if (step.kind === "tool") return isSought(step) ? map(step) : null

    const rank = step.steps.findLastIndex(isSought)
    const child = step.steps[rank]
    return child === undefined ? null : { ...step, steps: step.steps.with(rank, map(child)) }
  })

/** Une étape a échoué, celles des sous-agents comprises : le groupe et la ligne d'un sous-agent s'ouvrent dessus. */
export const hasFailedStep = (steps: readonly Step[]): boolean =>
  steps.some(
    (step) => step.state === "error" || (step.kind === "agent" && hasFailedStep(step.steps)),
  )

export const stepsOf = (items: Items): readonly Step[] =>
  items.flatMap((item) => (item.kind === "steps" ? item.steps : []))

/** Appels d'un fil, ceux des sous-agents compris. */
export const toolStepsOf = (items: Items): readonly ToolStep[] =>
  stepsOf(items).flatMap((step) => (step.kind === "tool" ? [step] : step.steps))

export const recordRefOf = ({ target }: ToolStep): RecordRef | null =>
  target?.kind === "entity" && target.id !== null ? { entity: target.entity, id: target.id } : null

const citedRecordOf = (step: ToolStep): CitedRecord | null => {
  const ref = recordRefOf(step)
  if (ref === null || step.written === null || step.written === "deleted") return ref

  return { ...ref, writtenBy: step.callId }
}

/** Fiches citées par les étapes d'un fil, celles des sous-agents comprises. */
export const recordRefsOf = (items: Items): readonly CitedRecord[] =>
  toolStepsOf(items).flatMap((step) => citedRecordOf(step) ?? [])

const isAgent =
  (agentId: string | null) =>
  (step: Step): step is AgentStep =>
    step.kind === "agent" && step.id === agentId

const isChildOf =
  (agentId: string) =>
  (step: Step): step is ToolStep =>
    step.kind === "tool" && step.agentId === agentId

// Une étape rejoint son sous-agent où qu'il soit ; non annoncé, elle reste dans le bloc
const placeToolStep = (items: Items, step: ToolStep): Items => {
  if (step.agentId === null) return appendStep(items, step)

  const owns = isAgent(step.agentId)
  return (
    replaceLastStep(items, (other) =>
      owns(other) ? { ...other, steps: [...other.steps, step] } : null,
    ) ?? appendStep(items, step)
  )
}

// Les appels reçus avant leur sous-agent le rejoignent à son arrivée
const placeAgentStep = (items: Items, agent: Omit<AgentStep, "steps">): Items => {
  const isChild = isChildOf(agent.id)
  const steps = stepsOf(items).filter(isChild)
  const others = mapBlocks(items, (block) => block.filter((step) => !isChild(step)))

  return appendStep(others, { ...agent, steps })
}

const endStateOf = (isError: boolean | null): StepState => (isError === true ? "error" : "done")

export function withToolEvent(items: Items, event: ToolEvent, durationMs: number | null): Items {
  const { callId, name, target, label, agentId } = event
  // Un outil masqué n'entre pas dans le fil : ni bloc vide ni étape en cours
  if (isHiddenTool(name)) return items
  const step = { kind: "tool", callId, toolName: name, target, label, agentId } as const

  switch (event.phase) {
    case "started":
      return placeToolStep(items, { ...step, state: "running", durationMs, written: null })
    case "finished": {
      const state = endStateOf(event.isError)

      return (
        replaceLastToolStep(
          items,
          (other) => other.callId === callId,
          (other) => ({
            ...other,
            // Un appel qu'agent-os a perdu finit sans cible ni libellé : ceux du départ restent
            target: target ?? other.target,
            label: label ?? other.label,
            state,
            durationMs,
          }),
        ) ?? placeToolStep(items, { ...step, state, durationMs, written: null })
      )
    }
    default:
      return assertNever(event.phase)
  }
}

export function withAgentEvent(items: Items, event: AgentEvent, durationMs: number | null): Items {
  const agent = { kind: "agent", id: event.agentId, label: event.label } as const

  switch (event.phase) {
    case "started":
      return placeAgentStep(items, { ...agent, state: "running", durationMs })
    case "finished": {
      const finished = { ...agent, state: endStateOf(event.isError), durationMs }
      const isFinished = isAgent(event.agentId)

      return (
        replaceLastStep(items, (step) => (isFinished(step) ? { ...step, ...finished } : null)) ??
        placeAgentStep(items, finished)
      )
    }
    default:
      return assertNever(event.phase)
  }
}

const READ_VERBS = ["search", "fetch", "query"] as const

// Tout autre verbe d'un outil de l'app écrit, `fetch_company_logo` compris
const isWriteTool = (name: string): boolean => {
  const verb = parseAppTool(name)?.verb
  return verb !== undefined && !isOneOf(READ_VERBS, verb)
}

/** La fiche se dit sur l'étape qui l'a écrite ; sans elle (run d'avant la release), sur sa ligne. */
export function withEntityEvent(items: Items, { entity, id, action }: EntityEvent): Items {
  // agent-os écrit la fin de l'outil avant son écriture : l'étape est déjà finie, avec l'identifiant
  return (
    replaceLastToolStep(
      items,
      // La cible d'abord : lire le verbe dans le nom de l'outil coûte plus qu'une comparaison
      ({ toolName, target, state, written }) =>
        target?.kind === "entity" &&
        target.entity === entity &&
        target.id === id &&
        state === "done" &&
        written === null &&
        isWriteTool(toolName),
      (writer) => ({ ...writer, written: action }),
    ) ?? [...items, { kind: "entity", entity, id, action }]
  )
}

/** Plus rien ne tourne une fois la tentative close, sous-agents et leurs appels compris. */
export const closeSteps = (items: Items, closed: "done" | "stopped"): Items =>
  mapBlocks(items, (steps) =>
    steps.map((step) => {
      if (step.kind === "tool") return closeRunning(step, closed)

      const children = keepUnchanged(
        step.steps,
        step.steps.map((child) => closeRunning(child, closed)),
      )
      return closeRunning(children === step.steps ? step : { ...step, steps: children }, closed)
    }),
  )
