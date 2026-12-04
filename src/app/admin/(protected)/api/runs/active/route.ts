import { getCurrentUser } from "@/lib/get-current-user"
import type { ActiveRunsResponse } from "@/lib/schemas/active-runs"
import { findActiveJobRuns } from "@/server/queries/job-runs"

const reply = (body: ActiveRunsResponse, status: number): Response =>
  Response.json(body, { status })

/**
 * État des runs en cours, lu par le polling de l'espace admin. Une route et non une Server Action : le navigateur
 * exécute ses actions une à la fois, une lecture lente d'agent-os retiendrait derrière elle chaque enregistrement.
 */
export async function GET(): Promise<Response> {
  await getCurrentUser()

  const runs = await findActiveJobRuns(new Date())
  return runs.ok ? reply({ ok: true, runs: runs.value }, 200) : reply({ ok: false }, 503)
}
