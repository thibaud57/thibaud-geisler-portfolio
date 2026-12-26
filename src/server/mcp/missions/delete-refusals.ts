import "server-only"

// Refus propres aux agents : l'admin garde la main sur un CRA envoyé et la suppression d'un chantier non vide.

// Un CRA envoyé est final : il atteste de ce qui est parti et à qui.
export const SENT_REPORT_REFUSAL =
  "This report was sent: it is final and kept for 10 years, so an agent can no longer change it, delete it or deposit a document on it. Leave it as is; only the owner changes it, from the admin."

export function activityReportRefusal({ sentAt }: { sentAt: Date | null }): string | null {
  return sentAt === null ? null : SENT_REPORT_REFUSAL
}

interface WorkstreamFacts {
  readonly epicCount: number
  readonly taskCount: number
  readonly openPointCount: number
  readonly noteCount: number
}

const counted = (count: number, noun: string): string[] =>
  count === 0 ? [] : [`${count} ${noun}${count === 1 ? "" : "s"}`]

export function workstreamRefusal(facts: WorkstreamFacts): string | null {
  const content = [
    ...counted(facts.epicCount, "epic"),
    ...counted(facts.taskCount, "task"),
    ...counted(facts.openPointCount, "open point"),
    ...counted(facts.noteCount, "note"),
  ]
  return content.length === 0
    ? null
    : `This workstream holds ${content.join(", ")}, so it cannot be deleted by an agent. Set its status to ABANDONNE with missions_update instead.`
}
