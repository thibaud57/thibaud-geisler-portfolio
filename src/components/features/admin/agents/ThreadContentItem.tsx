"use client"

import { memo, useState } from "react"
import { FilePen, FileX, ShieldCheck } from "lucide-react"

import { Trace } from "@/components/ui/trace"
import type { AnswerIn, Decision, EntityAction } from "@/generated/agent-os/types.gen"
import { recordHref } from "@/lib/admin/record-href"
import {
  CHOICE_OUTCOMES,
  type ApprovalOutcome,
  type MessageItem,
  type ProposalOutcome,
  type ThreadItem,
} from "@/lib/agent-jobs/thread"
import { assertNever } from "@/lib/assert-never"
import type { IconComponent } from "@/lib/icons"

import { RunImage } from "./RunImage"
import { StepGroup } from "./StepGroup"
import { StreamingMarkdown } from "./StreamingMarkdown"
import { ThreadProposal, type ThreadProposalVerbs } from "./ThreadProposal"
import { ThreadQuestionnaire } from "./ThreadQuestionnaire"
import { TraceEntry } from "./TraceEntry"
import { useSmoothedText } from "./use-smoothed-text"

export interface ToastText {
  title: string
  description: string
}

/** Toasts qui nomment l'agent du fil : le job, ou l'assistant. */
export interface ThreadToasts {
  answered: ToastText
  approved: ToastText
  denied: ToastText
}

export const JOB_TOASTS: ThreadToasts = {
  answered: { title: "Réponse envoyée", description: "Le job reprend." },
  approved: { title: "Outil autorisé", description: "Le job reprend." },
  denied: { title: "Outil refusé", description: "Le job continue sans lui." },
}

export const DEV_RUN_TOASTS: ThreadToasts = {
  answered: { title: "Réponse envoyée", description: "Le run reprend." },
  approved: { title: "Outil autorisé", description: "Le run reprend." },
  denied: { title: "Outil refusé", description: "Le run continue sans lui." },
}

export const SESSION_TOASTS: ThreadToasts = {
  answered: { title: "Réponse envoyée", description: "La session reprend." },
  approved: { title: "Outil autorisé", description: "La session reprend." },
  denied: { title: "Outil refusé", description: "La session continue sans lui." },
}

/** Réponses du propriétaire : chacune rend `true` quand l'action a réussi (le toast est déjà posé), `false` sinon. */
export interface ThreadActions {
  answer: (answers: AnswerIn["answers"], done: ToastText) => Promise<boolean>
  decide: (approvalId: string, decision: Decision, done: ToastText) => Promise<boolean>
}

const PROPOSAL_VERBS: ThreadProposalVerbs = { refuse: "Refuser", accept: "Accepter" }
const APPROVAL_VERBS: ThreadProposalVerbs = { refuse: "Refuser", accept: "Autoriser" }

const PROPOSAL_REPLIES = {
  accept: {
    choice: "Accepter",
    outcome: CHOICE_OUTCOMES.Accepter,
    toast: (title: string): ToastText => ({
      title: "Proposition acceptée",
      description: title.replace(/ \?$/, ""),
    }),
  },
  refuse: {
    choice: "Refuser",
    outcome: CHOICE_OUTCOMES.Refuser,
    toast: (): ToastText => ({ title: "Proposition refusée", description: "Rien n'est écrit." }),
  },
} as const satisfies Record<
  "accept" | "refuse",
  { choice: string; outcome: ProposalOutcome; toast: (title: string) => ToastText }
>

const APPROVAL_REPLIES = {
  accept: { decision: "approve", outcome: "Autorisé", toast: "approved" },
  refuse: { decision: "deny", outcome: "Refusé", toast: "denied" },
} as const satisfies Record<
  "accept" | "refuse",
  { decision: Decision; outcome: ApprovalOutcome; toast: keyof ThreadToasts }
>

// Un composant par texte : la révélation d'un message est la sienne. Mémoïsé, chaque événement du fil rendant
// tous les textes déjà écrits
const SmoothedText = memo(function SmoothedText({ markdown }: { markdown: string }) {
  return <StreamingMarkdown markdown={useSmoothedText(markdown)} />
})

const entityLineView = (action: EntityAction, entity: string, id: string) => {
  switch (action) {
    case "created":
    case "updated":
      return { icon: FilePen, title: "Fiche écrite", href: recordHref(entity, id) }
    case "deleted":
      // Une fiche supprimée n'a plus de page à ouvrir.
      return { icon: FileX, title: "Fiche supprimée", href: null }
    default:
      return assertNever(action)
  }
}

// Run d'avant la release : sans étape à qui la rattacher, l'écriture garde sa ligne
function EntityLine({ entity, id, action }: { entity: string; id: string; action: EntityAction }) {
  return <TraceEntry {...entityLineView(action, entity, id)} durationMs={null} />
}

// L'issue rejouée par le flux fait foi : le clic ne tient la place que jusqu'à l'arrivée de l'événement de réponse
function useChosenOutcome<O extends ProposalOutcome | ApprovalOutcome>(streamed: O | null) {
  const [chosen, setChosen] = useState<O | null>(null)

  // Seule une réponse partie prend la place de l'issue
  const reply = (outcome: O, send: () => Promise<boolean>) => async () => {
    if (await send()) setChosen(outcome)
  }

  return { outcome: streamed ?? chosen, reply }
}

interface CardProps<T extends ThreadItem> {
  item: T
  pending: boolean
  actions: ThreadActions
  toasts: ThreadToasts
}

function ProposalCard({
  item,
  icon,
  pending,
  actions,
}: Omit<CardProps<Extract<ThreadItem, { kind: "proposal" }>>, "toasts"> & {
  icon: IconComponent
}) {
  const { outcome, reply } = useChosenOutcome(item.outcome)

  const replyWith = (key: keyof typeof PROPOSAL_REPLIES) => {
    const { choice, outcome: next, toast } = PROPOSAL_REPLIES[key]
    return reply(next, () =>
      actions.answer({ [item.question]: { kind: "choice", labels: [choice] } }, toast(item.title)),
    )
  }

  return (
    <ThreadProposal
      icon={icon}
      title={item.title}
      lines={item.lines}
      outcome={outcome}
      verbs={PROPOSAL_VERBS}
      reply={pending ? { accept: replyWith("accept"), refuse: replyWith("refuse") } : null}
    />
  )
}

function ApprovalCard({
  item,
  pending,
  actions,
  toasts,
}: CardProps<Extract<ThreadItem, { kind: "approval" }>>) {
  const { outcome, reply } = useChosenOutcome(item.outcome)

  const replyWith = (key: keyof typeof APPROVAL_REPLIES) => {
    const { decision, outcome: next, toast } = APPROVAL_REPLIES[key]
    return reply(next, () => actions.decide(item.approvalId, decision, toasts[toast]))
  }

  return (
    <ThreadProposal
      icon={ShieldCheck}
      title={`Autoriser ${item.toolName} ?`}
      lines={item.reason === null ? [item.arguments] : [item.arguments, item.reason]}
      outcome={outcome}
      verbs={APPROVAL_VERBS}
      reply={pending ? { accept: replyWith("accept"), refuse: replyWith("refuse") } : null}
    />
  )
}

interface Props {
  item: MessageItem
  proposalIcon: IconComponent
  /** Vrai pour la dernière question ou le dernier accord, tant que le run l'attend. */
  pending: boolean
  actions: ThreadActions
  toasts: ThreadToasts
}

/** Une pièce de la réponse de l'agent, dans le `MessageContent` de son tour. */
export function ThreadContentItem({ item, proposalIcon, pending, actions, toasts }: Props) {
  switch (item.kind) {
    case "steps":
      return <StepGroup steps={item.steps} />
    case "text":
      return <SmoothedText markdown={item.markdown} />
    case "entity":
      return (
        <Trace>
          <EntityLine entity={item.entity} id={item.id} action={item.action} />
        </Trace>
      )
    case "proposal":
      return <ProposalCard item={item} icon={proposalIcon} pending={pending} actions={actions} />
    case "approval":
      return <ApprovalCard item={item} pending={pending} actions={actions} toasts={toasts} />
    case "questionnaire":
      return (
        <ThreadQuestionnaire
          questions={item.questions}
          answers={item.answers}
          pending={pending}
          onAnswer={(answers) => actions.answer(answers, toasts.answered)}
        />
      )
    case "image":
      return <RunImage runId={item.runId} attachmentId={item.attachmentId} caption={item.caption} />
    default:
      return assertNever(item)
  }
}
