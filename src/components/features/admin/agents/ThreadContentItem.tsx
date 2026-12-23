"use client"

import { useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { FilePen, FileX, ShieldCheck } from "lucide-react"

import { Trace, TraceDescription, TraceIcon, TraceLine, TraceTitle } from "@/components/ui/trace"
import type { AnswerIn, Decision, EntityAction } from "@/generated/agent-os/types.gen"
import { detailHref } from "@/lib/admin/detail-links"
import {
  ADMIN_COMPANIES_PATH,
  ADMIN_LEADS_PATH,
  engagementNotePath,
  engagementPagePath,
} from "@/lib/admin/routes"
import { formatStepDuration } from "@/lib/agent-jobs/format-duration"
import {
  CHOICE_OUTCOMES,
  type ApprovalOutcome,
  type MessageItem,
  type ProposalOutcome,
  type Step,
  type ThreadItem,
} from "@/lib/agent-jobs/thread"
import { assertNever } from "@/lib/assert-never"
import { accountingRecordHref, isAccountingEntity } from "@/lib/comptabilite/record-links"
import type { IconComponent } from "@/lib/icons"
import { engagementNoteIdSchema, opportunityIdSchema } from "@/lib/ids"
import { isMissionEntity, missionRecordPath } from "@/lib/missions/record-links"

import { StreamingMarkdown } from "./StreamingMarkdown"
import { ThreadProposal, type ThreadProposalVerbs } from "./ThreadProposal"
import { ThreadQuestionnaire } from "./ThreadQuestionnaire"
import { toolIcon } from "./tool-icons"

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

const entityHref = (entity: string, id: string): Route | null => {
  if (isMissionEntity(entity)) return missionRecordPath(entity, id)
  if (isAccountingEntity(entity)) return accountingRecordHref(entity, id)
  switch (entity) {
    case "company":
      return detailHref(ADMIN_COMPANIES_PATH, id)
    case "lead":
      return detailHref(ADMIN_LEADS_PATH, id)
    // L'identifiant d'un journal est celui de son opportunité.
    case "engagement-journal": {
      const opportunityId = opportunityIdSchema.safeParse(id)
      return opportunityId.success ? engagementPagePath(opportunityId.data) : null
    }
    // Une note n'a pas de page : la route redirige vers la fiche de son engagement.
    case "engagement-note": {
      const noteId = engagementNoteIdSchema.safeParse(id)
      return noteId.success ? engagementNotePath(noteId.data) : null
    }
    default:
      return null
  }
}

const entityLineView = (action: EntityAction, entity: string, id: string) => {
  switch (action) {
    case "created":
    case "updated":
      return { Icon: FilePen, title: "Fiche écrite", href: entityHref(entity, id) }
    case "deleted":
      // Une fiche supprimée n'a plus de page à ouvrir.
      return { Icon: FileX, title: "Fiche supprimée", href: null }
    default:
      return assertNever(action)
  }
}

function EntityLine({ entity, id, action }: { entity: string; id: string; action: EntityAction }) {
  const { Icon, title, href } = entityLineView(action, entity, id)
  const line = (
    <TraceLine>
      <TraceIcon>
        <Icon />
      </TraceIcon>
      <TraceTitle>{title}</TraceTitle>
    </TraceLine>
  )

  return <Trace>{href === null ? line : <Link href={href}>{line}</Link>}</Trace>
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
      return <StepsTrace steps={item.steps} />
    case "text":
      return <StreamingMarkdown markdown={item.markdown} />
    case "entity":
      return <EntityLine entity={item.entity} id={item.id} action={item.action} />
    case "proposal":
      return <ProposalCard item={item} icon={proposalIcon} pending={pending} actions={actions} />
    case "approval":
      return <ApprovalCard item={item} pending={pending} actions={actions} toasts={toasts} />
    case "questionnaire":
      return (
        <ThreadQuestionnaire
          questions={item.questions}
          pending={pending}
          onAnswer={(answers) => actions.answer(answers, toasts.answered)}
        />
      )
    default:
      return assertNever(item)
  }
}
