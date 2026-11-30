"use client"

import { useState } from "react"
import Link from "next/link"
import { FilePen, ShieldCheck } from "lucide-react"

import { Trace, TraceDescription, TraceIcon, TraceLine, TraceTitle } from "@/components/ui/trace"
import type { AnswerIn, Decision } from "@/generated/agent-os/types.gen"
import type { CrmJob } from "@/generated/prisma/client"
import { detailHref } from "@/lib/admin/detail-links"
import { ADMIN_COMPANIES_PATH, ADMIN_LEADS_PATH } from "@/lib/admin/routes"
import { formatStepDuration } from "@/lib/agent-jobs/format-duration"
import type {
  ApprovalOutcome,
  MessageItem,
  ProposalOutcome,
  Step,
  ThreadItem,
} from "@/lib/agent-jobs/thread"
import { assertNever } from "@/lib/assert-never"

import { JOB_ICONS } from "./job-display"
import { StreamingMarkdown } from "./StreamingMarkdown"
import { ThreadProposal, type ThreadProposalVerbs } from "./ThreadProposal"
import { ThreadQuestionnaire } from "./ThreadQuestionnaire"
import { toolIcon } from "./tool-icons"

export interface ToastText {
  title: string
  description: string
}

export const ANSWER_SENT: ToastText = { title: "Réponse envoyée", description: "Le job reprend." }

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
    outcome: "Acceptée",
    toast: (title: string): ToastText => ({
      title: "Proposition acceptée",
      description: title.replace(/ \?$/, ""),
    }),
  },
  refuse: {
    choice: "Refuser",
    outcome: "Refusée",
    toast: (): ToastText => ({ title: "Proposition refusée", description: "Rien n'est écrit." }),
  },
} as const satisfies Record<
  "accept" | "refuse",
  { choice: string; outcome: ProposalOutcome; toast: (title: string) => ToastText }
>

const APPROVAL_REPLIES = {
  accept: {
    decision: "approve",
    outcome: "Autorisé",
    toast: { title: "Outil autorisé", description: "Le job reprend." },
  },
  refuse: {
    decision: "deny",
    outcome: "Refusé",
    toast: { title: "Outil refusé", description: "Le job continue sans lui." },
  },
} as const satisfies Record<
  "accept" | "refuse",
  { decision: Decision; outcome: ApprovalOutcome; toast: ToastText }
>

function StepsTrace({ steps }: { steps: readonly Step[] }) {
  return (
    <Trace>
      {steps.map((step) => {
        const Icon = toolIcon(step.toolName)
        return (
          <TraceLine key={step.callId} status={step.state === "done" ? undefined : step.state}>
            <TraceIcon>
              <Icon />
            </TraceIcon>
            <TraceTitle>{step.label}</TraceTitle>
            {step.state === "done" && step.durationMs !== null ? (
              <TraceDescription>{formatStepDuration(step.durationMs)}</TraceDescription>
            ) : null}
          </TraceLine>
        )
      })}
    </Trace>
  )
}

const entityHref = (entity: string, id: string) => {
  switch (entity) {
    case "company":
      return detailHref(ADMIN_COMPANIES_PATH, id)
    case "lead":
      return detailHref(ADMIN_LEADS_PATH, id)
    default:
      return null
  }
}

function EntityLine({ entity, id }: { entity: string; id: string }) {
  const href = entityHref(entity, id)
  const line = (
    <TraceLine>
      <TraceIcon>
        <FilePen />
      </TraceIcon>
      <TraceTitle>Fiche écrite</TraceTitle>
    </TraceLine>
  )

  return <Trace>{href === null ? line : <Link href={href}>{line}</Link>}</Trace>
}

// L'issue rejouée par le flux fait foi : le clic ne tient la place que jusqu'à l'arrivée de l'événement de réponse
function useChosenOutcome<O extends ProposalOutcome | ApprovalOutcome>(streamed: O | null) {
  const [chosen, setChosen] = useState<O | null>(null)

  // `send` rend `true` quand la réponse est partie : seule celle-là prend la place de l'issue
  const reply = (outcome: O, send: () => Promise<boolean>) => async () => {
    if (await send()) setChosen(outcome)
  }

  return { outcome: streamed ?? chosen, reply }
}

interface CardProps<T extends ThreadItem> {
  item: T
  pending: boolean
  actions: ThreadActions
}

function ProposalCard({
  item,
  job,
  pending,
  actions,
}: CardProps<Extract<ThreadItem, { kind: "proposal" }>> & { job: CrmJob }) {
  const { outcome, reply } = useChosenOutcome(item.outcome)

  const replyWith = (key: keyof typeof PROPOSAL_REPLIES) => {
    const { choice, outcome: next, toast } = PROPOSAL_REPLIES[key]
    return reply(next, () =>
      actions.answer({ [item.question]: { kind: "choice", labels: [choice] } }, toast(item.title)),
    )
  }

  return (
    <ThreadProposal
      icon={JOB_ICONS[job]}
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
}: CardProps<Extract<ThreadItem, { kind: "approval" }>>) {
  const { outcome, reply } = useChosenOutcome(item.outcome)

  const replyWith = (key: keyof typeof APPROVAL_REPLIES) => {
    const { decision, outcome: next, toast } = APPROVAL_REPLIES[key]
    return reply(next, () => actions.decide(item.approvalId, decision, toast))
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
  job: CrmJob
  /** Vrai pour la dernière question ou le dernier accord, tant que le run l'attend. */
  pending: boolean
  actions: ThreadActions
}

/** Une pièce de la réponse de l'agent, dans le `MessageContent` de son tour. */
export function ThreadContentItem({ item, job, pending, actions }: Props) {
  switch (item.kind) {
    case "steps":
      return <StepsTrace steps={item.steps} />
    case "text":
      return <StreamingMarkdown markdown={item.markdown} />
    case "entity":
      return <EntityLine entity={item.entity} id={item.id} />
    case "proposal":
      return <ProposalCard item={item} job={job} pending={pending} actions={actions} />
    case "approval":
      return <ApprovalCard item={item} pending={pending} actions={actions} />
    case "questionnaire":
      return (
        <ThreadQuestionnaire
          questions={item.questions}
          pending={pending}
          onAnswer={(answers) => actions.answer(answers, ANSWER_SENT)}
        />
      )
    default:
      return assertNever(item)
  }
}
