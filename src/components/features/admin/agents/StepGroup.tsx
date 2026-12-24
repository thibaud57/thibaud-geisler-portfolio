"use client"

import { createContext, useContext, useState } from "react"
import {
  Bot,
  CircleX,
  FilePen,
  Globe,
  MousePointerClick,
  Search,
  Terminal,
  TriangleAlert,
} from "lucide-react"

import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
} from "@/components/ui/trace"
import { recordHref } from "@/lib/admin/record-href"
import { isDeletion, natureOf, summaryOf, type StepNature } from "@/lib/agent-jobs/step-summary"
import type { AgentStep, Step, StepState, ToolStep } from "@/lib/agent-jobs/thread"
import { hasFailedStep, recordRefOf } from "@/lib/agent-jobs/thread-steps"
import { stepTitle } from "@/lib/agent-jobs/tool-labels"
import type { IconComponent } from "@/lib/icons"
import { isOneOf } from "@/lib/is-one-of"
import { cn } from "@/lib/utils"

import { TASK_DISPLAYS } from "./RunProgressList"
import { toolStepIcon } from "./tool-icons"
import { TRACE_TARGET, TraceEntry, type TraceTone } from "./TraceEntry"
import type { useRecordLabels } from "./use-record-labels"

/** Noms des fiches citées par le fil, lus une fois pour tous ses groupes. */
export const RecordLabelsContext = createContext<ReturnType<typeof useRecordLabels>>(
  () => undefined,
)

function ToolLine({ step }: { step: ToolStep }) {
  const recordLabelOf = useContext(RecordLabelsContext)
  const ref = recordRefOf(step)
  const record = ref === null ? undefined : recordLabelOf(ref)
  const { title, description } = stepTitle(step, record?.label ?? null)
  // `null` : fiche lue comme introuvable ; `undefined` : pas encore lue, le lien ne l'attend pas
  const href =
    ref === null || record === null || isDeletion(step) ? null : recordHref(ref.entity, ref.id)

  // La barre reste avec le nom : « dossier…/nom » se lit encore une fois le dossier tronqué
  const nameStart = step.target?.kind === "path" ? Math.max(title.lastIndexOf("/"), 0) : 0

  return (
    <TraceEntry
      {...TASK_DISPLAYS[step.state]}
      icon={toolStepIcon(step)}
      folder={title.slice(0, nameStart)}
      title={title.slice(nameStart)}
      description={description}
      durationMs={step.state === "done" ? step.durationMs : null}
      href={href}
    />
  )
}

// Son propre échec garde son glyphe ; celui d'une de ses étapes se signale comme sur un groupe
const agentDisplayOf = (state: StepState, childFailed: boolean) => {
  const display = TASK_DISPLAYS[state]
  const labelled = childFailed
    ? { ...display, stateLabel: `${display.stateLabel}, une étape en échec` }
    : display
  if (state === "error") return { ...labelled, icon: CircleX }

  return childFailed
    ? { ...labelled, icon: TriangleAlert, tone: "warning" as const }
    : { ...labelled, icon: Bot }
}

interface AgentLineProps {
  step: AgentStep
  /** Geste du propriétaire, `null` sans geste. */
  chosenOpen: boolean | null
  onOpenChange: (open: boolean) => void
}

// Les étapes d'un sous-agent se lisent ligne à ligne, sans sous-groupe
function AgentLine({ step, chosenOpen, onOpenChange }: AgentLineProps) {
  const childFailed = hasFailedStep(step.steps)
  const line = (
    <TraceEntry
      {...agentDisplayOf(step.state, childFailed)}
      title={step.label}
      durationMs={step.durationMs}
    />
  )

  return step.steps.length === 0 ? (
    line
  ) : (
    <TraceCollapsible open={chosenOpen ?? childFailed} onOpenChange={onOpenChange}>
      <TraceCollapsibleTrigger className={TRACE_TARGET}>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Trace>
          {step.steps.map((child) => (
            <ToolLine key={child.callId} step={child} />
          ))}
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

const WRITE_NATURES = [
  "record-written",
  "record-deleted",
  "file-written",
] as const satisfies readonly StepNature[]

// Glyphe d'un groupe d'une seule nature ; les autres gardent la loupe
const NATURE_ICONS: Partial<Record<StepNature, IconComponent>> = {
  command: Terminal,
  "web-search": Globe,
  "page-read": Globe,
  browser: MousePointerClick,
  agent: Bot,
}

const groupDisplayOf = (steps: readonly Step[]): { icon: IconComponent; tone?: TraceTone } => {
  if (hasFailedStep(steps)) return { icon: TriangleAlert, tone: "warning" }
  // Seule une étape aboutie prouve une écriture
  if (steps.some((step) => step.state === "done" && isOneOf(WRITE_NATURES, natureOf(step)))) {
    return { icon: FilePen }
  }

  const [nature, ...others] = new Set(steps.map(natureOf))
  const icon = nature === undefined || others.length > 0 ? undefined : NATURE_ICONS[nature]

  return { icon: icon ?? Search }
}

// Le compte des échecs ferme le résumé : il passe à la ligne au lieu de se tronquer, glyphes calés sur la première
const SUMMARY_WRAP =
  "items-start *:data-[slot=trace-line]:items-start **:data-[slot=trace-icon]:mt-0.5 **:data-[slot=trace-title]:whitespace-normal"

/** Étapes d'un bloc : les finies repliées sous leur résumé dès la deuxième, les étapes en cours dessous. */
export function StepGroup({ steps }: { steps: readonly Step[] }) {
  // Sans geste du propriétaire, une erreur ouvre le groupe, même déjà affiché replié
  const [chosenOpen, setChosenOpen] = useState<boolean | null>(null)
  // Tenu ici : la ligne d'un sous-agent est remontée quand elle rejoint le groupe ou qu'il se replie
  const [chosenAgents, setChosenAgents] = useState<ReadonlyMap<string, boolean>>(new Map())
  const finished = steps.filter((step) => step.state !== "running")
  const summary = summaryOf(finished)
  const failed = hasFailedStep(finished)
  const lines = summary === null ? steps : steps.filter((step) => step.state === "running")

  const stepLineOf = (step: Step) =>
    step.kind === "tool" ? (
      <ToolLine key={step.callId} step={step} />
    ) : (
      <AgentLine
        key={step.id}
        step={step}
        chosenOpen={chosenAgents.get(step.id) ?? null}
        onOpenChange={(open) => {
          setChosenAgents((known) => new Map([...known, [step.id, open]]))
        }}
      />
    )

  return (
    <Trace>
      {summary === null ? null : (
        <TraceCollapsible open={chosenOpen ?? failed} onOpenChange={setChosenOpen}>
          <TraceCollapsibleTrigger className={cn(TRACE_TARGET, SUMMARY_WRAP)}>
            <TraceEntry {...groupDisplayOf(finished)} title={summary} durationMs={null} />
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>
            <Trace>{finished.map(stepLineOf)}</Trace>
          </TraceCollapsibleContent>
        </TraceCollapsible>
      )}
      {lines.map(stepLineOf)}
    </Trace>
  )
}
