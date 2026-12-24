import { FileText, GitPullRequest } from "lucide-react"

import type { OpenDevRun } from "@/components/features/admin/agents/DevRunThread"
import { DEV_RUN_ICONS } from "@/components/features/admin/agents/dev-run-icons"
import { detailHref } from "@/lib/admin/detail-links"
import { ADMIN_DEV_CARDS_PATH } from "@/lib/admin/routes"
import type { ActiveCardRun } from "@/lib/agent-jobs/active-runs"
import { joinParts, launchedFromText } from "@/lib/agent-jobs/jobs"
import {
  DEV_CARD_STATUS_TEXTS,
  DEV_CARD_STOP_TEXTS,
  DEV_RUN_TYPE_LABELS,
} from "@/lib/dev/card-runs"
import { devCardRef } from "@/lib/dev/dev-cards"
import { githubFileUrl } from "@/lib/dev/dev-projects"
import { pullRequestLabel } from "@/lib/dev/pull-requests"
import { parseSubprojectRef } from "@/lib/dev/subproject-ref"
import type { DevCardRow } from "@/server/queries/dev-cards"

/** Ce que le panneau des runs et une carte savent tous deux d'un run. */
export type DevCardRunRef = Pick<ActiveCardRun, "runId" | "type" | "card">

/** Le run d'une carte lue à l'écran, sous la forme que `devCardThreadOf` attend. */
export const devCardRunRefOf = (
  { id, number, project, subproject, pullRequest }: DevCardRow,
  { runId, type }: NonNullable<DevCardRow["run"]>,
): DevCardRunRef => ({
  runId,
  type,
  card: { id, number, projectName: project.name, repo: project.repo, subproject, pullRequest },
})

// Seule une implémentation suit une spec : une correction part d'une issue, une clôture de la feature entière
function specLinks({ type, card: { repo, subproject } }: DevCardRunRef): OpenDevRun["links"] {
  if (type !== "IMPLEMENTATION" || repo === null || subproject === null) return []
  const { specPath } = parseSubprojectRef(subproject)
  const label = specPath.split("/").slice(-2).join("/")
  return [{ icon: FileText, label, url: githubFileUrl(repo, specPath) }]
}

const pullRequestLinks = ({ card: { pullRequest } }: DevCardRunRef): OpenDevRun["links"] =>
  pullRequest
    ? [{ icon: GitPullRequest, label: pullRequestLabel(pullRequest), url: pullRequest.url }]
    : []

/** Le fil du run d'une carte, tel que la fenêtre des agents l'ouvre. */
export function devCardThreadOf(run: DevCardRunRef): OpenDevRun {
  const { runId, type, card } = run
  const ref = devCardRef(card.number)

  return {
    runId,
    name: joinParts(DEV_RUN_TYPE_LABELS[type], ref),
    icon: DEV_RUN_ICONS[type],
    origin: {
      label: launchedFromText(`la carte ${ref}`, card.projectName),
      href: detailHref(ADMIN_DEV_CARDS_PATH, card.id),
    },
    links: [...specLinks(run), ...pullRequestLinks(run)],
    stopTexts: DEV_CARD_STOP_TEXTS,
    statusTexts: DEV_CARD_STATUS_TEXTS,
  }
}
