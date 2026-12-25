import type { OpenDevRun } from "@/components/features/admin/agents/DevRunThread"
import { ADMIN_DEV_SPECS_PATH } from "@/lib/admin/routes"
import type { ActiveSessionRun } from "@/lib/agent-jobs/active-runs"
import { joinParts, launchedFromText } from "@/lib/agent-jobs/jobs"
import {
  SESSION_STATUS_TEXTS,
  SESSION_STOP_TEXTS,
  SPEC_SESSION_ICONS,
  SPEC_SESSION_TYPE_LABELS,
  SPEC_SESSIONS_PAGE,
} from "@/lib/dev/spec-sessions"
import type { SpecSessionRow } from "@/server/queries/dev-spec-sessions"

/** Ce que le panneau des runs, la liste et une carte savent tous d'un run de session. */
export type SpecSessionRunRef = Pick<ActiveSessionRun, "runId" | "session">

type ReadSession = Pick<SpecSessionRow, "runId" | "id" | "type" | "title"> & {
  readonly project: { readonly name: string }
}

/** Le run d'une session lue à l'écran (liste, carte), sous la forme que `specSessionThreadOf` attend. */
export const specSessionRunRefOf = ({
  runId,
  id,
  type,
  title,
  project,
}: ReadSession): SpecSessionRunRef => ({
  runId,
  session: { id, type, title, projectName: project.name },
})

/** Le fil du run d'une session, tel que la fenêtre des agents l'ouvre. */
export function specSessionThreadOf({
  runId,
  session: { type, title, projectName },
}: SpecSessionRunRef): OpenDevRun {
  return {
    runId,
    name: joinParts(SPEC_SESSION_TYPE_LABELS[type], title),
    icon: SPEC_SESSION_ICONS[type],
    origin: {
      label: launchedFromText(SPEC_SESSIONS_PAGE.title, projectName),
      href: ADMIN_DEV_SPECS_PATH,
    },
    links: [],
    stopTexts: SESSION_STOP_TEXTS,
    statusTexts: SESSION_STATUS_TEXTS,
  }
}
