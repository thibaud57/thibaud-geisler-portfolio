import "server-only"

// Refus propres aux agents : l'admin garde la suppression d'un CRA envoyé et d'un chantier non vide.

export function activityReportRefusal({ sentAt }: { sentAt: Date | null }): string | null {
  return sentAt === null
    ? null
    : "This report was sent, and a sent report is kept for 10 years: it cannot be deleted by an agent. Leave it as is."
}

interface WorkstreamFacts {
  readonly taskCount: number
  readonly deliverableCount: number
  readonly openPointCount: number
  readonly noteCount: number
}

const counted = (count: number, noun: string): string[] =>
  count === 0 ? [] : [`${count} ${noun}${count === 1 ? "" : "s"}`]

export function workstreamRefusal(facts: WorkstreamFacts): string | null {
  const content = [
    ...counted(facts.taskCount, "task"),
    ...counted(facts.deliverableCount, "deliverable"),
    ...counted(facts.openPointCount, "open point"),
    ...counted(facts.noteCount, "note"),
  ]
  return content.length === 0
    ? null
    : `This workstream holds ${content.join(", ")}, so it cannot be deleted by an agent. Set its status to ABANDONNE with missions_update instead.`
}
