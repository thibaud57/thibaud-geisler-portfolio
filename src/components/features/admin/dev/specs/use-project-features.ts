import { useEffect, useState } from "react"

import { devProjectFeaturesPath } from "@/lib/admin/routes"
import { isBrowserFetchFailure } from "@/lib/assistant/fetch-failure"
import type { DevProjectId } from "@/lib/ids"
import {
  devProjectFeaturesResponseSchema,
  type DevProjectFeaturesResponse,
} from "@/lib/schemas/dev-spec-session"

/** Une demande par choix de projet : son identité seule dit quelle réponse vaut encore. */
export interface ProjectChoice {
  readonly id: DevProjectId | null
}

export type ProjectFeaturesRead = DevProjectFeaturesResponse | { readonly ok: null }

const READING = { ok: null } as const satisfies ProjectFeaturesRead
const UNAVAILABLE = { ok: false, reason: "unavailable" } as const satisfies ProjectFeaturesRead

async function readFeatures(
  projectId: DevProjectId,
  signal: AbortSignal,
): Promise<ProjectFeaturesRead> {
  try {
    const response = await fetch(devProjectFeaturesPath(projectId), { cache: "no-store", signal })
    if (!response.ok) return UNAVAILABLE
    const body = devProjectFeaturesResponseSchema.safeParse(await response.json())
    return body.success ? body.data : UNAVAILABLE
  } catch (err) {
    if (!isBrowserFetchFailure(err)) throw err
    return UNAVAILABLE
  }
}

/** Les features du dépôt du projet choisi, relues à chaque choix. */
export function useProjectFeatures(choice: ProjectChoice): ProjectFeaturesRead {
  const [answer, setAnswer] = useState<{
    readonly choice: ProjectChoice
    readonly read: ProjectFeaturesRead
  } | null>(null)

  useEffect(() => {
    if (choice.id === null) return
    const controller = new AbortController()
    void readFeatures(choice.id, controller.signal).then((read) => {
      if (!controller.signal.aborted) setAnswer({ choice, read })
    })
    return () => {
      controller.abort()
    }
  }, [choice])

  return answer?.choice === choice ? answer.read : READING
}
