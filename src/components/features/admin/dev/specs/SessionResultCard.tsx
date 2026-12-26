import { Columns3, FileText, GitPullRequest } from "lucide-react"

import { RunResultCard } from "@/components/features/admin/agents/RunResultCard"
import { LINKED_LINE, TraceEntry } from "@/components/features/admin/agents/TraceEntry"
import { ExternalUrl } from "@/components/features/admin/display/ExternalUrl"
import { InlineRecordLink } from "@/components/features/admin/display/record-links"
import { detailHref } from "@/lib/admin/detail-links"
import { ADMIN_DEV_CARDS_PATH } from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import { sessionResultLines, type SessionResultLine } from "@/lib/dev/spec-session-view"
import type { SpecSessionView } from "@/server/queries/dev-spec-sessions"

const PENDING_ICONS = { "Pull request": GitPullRequest, Cartes: Columns3 } as const

function ResultLine({ line }: { line: SessionResultLine }) {
  switch (line.kind) {
    case "pending":
      return (
        <TraceEntry
          icon={PENDING_ICONS[line.label]}
          title={line.label}
          status="pending"
          stateLabel="à venir"
          durationMs={null}
        />
      )
    case "nothing":
      return <TraceEntry icon={GitPullRequest} title="Rien à relire" durationMs={null} />
    case "pull_request":
      return (
        <TraceEntry
          icon={GitPullRequest}
          title={<ExternalUrl url={line.url}>{line.label}</ExternalUrl>}
          durationMs={null}
          className={LINKED_LINE}
        />
      )
    case "card":
      return (
        <TraceEntry
          icon={FileText}
          title={
            line.specHref === null ? (
              line.title
            ) : (
              <ExternalUrl url={line.specHref}>{line.title}</ExternalUrl>
            )
          }
          description={
            // La description d'une ligne est pâle : le lien reprend son contraste et se souligne
            <InlineRecordLink
              href={detailHref(ADMIN_DEV_CARDS_PATH, line.id)}
              className="text-muted-foreground underline hover:text-foreground"
            >
              {line.detail}
            </InlineRecordLink>
          }
          durationMs={null}
          className={LINKED_LINE}
        />
      )
    case "card_count":
      return <TraceEntry icon={Columns3} title={line.label} durationMs={null} />
    default:
      return assertNever(line)
  }
}

export function SessionResultCard({ session }: { session: SpecSessionView }) {
  return (
    <RunResultCard>
      {/* Clés par rang : les lignes n'ont pas d'état propre */}
      {sessionResultLines(session).map((line, rank) => (
        <ResultLine key={rank} line={line} />
      ))}
    </RunResultCard>
  )
}
