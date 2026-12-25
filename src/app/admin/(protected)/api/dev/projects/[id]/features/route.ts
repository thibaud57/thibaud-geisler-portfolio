import { assertNever } from "@/lib/assert-never"
import { getCurrentUser } from "@/lib/get-current-user"
import { devProjectIdSchema } from "@/lib/ids"
import type { DevProjectFeaturesResponse } from "@/lib/schemas/dev-spec-session"
import { findDevProjectFeatures } from "@/server/queries/dev-spec-sessions"

const reply = (body: DevProjectFeaturesResponse, status = 200): Response =>
  Response.json(body, { status })

const notFound = (): Response => new Response(null, { status: 404 })

/**
 * Features du dépôt d'un projet, lues par le formulaire d'une session. Une route et non une Server Action : la
 * lecture se répète à chaque changement de projet.
 */
export async function GET(
  _request: Request,
  context: RouteContext<"/admin/api/dev/projects/[id]/features">,
): Promise<Response> {
  await getCurrentUser()

  const projectId = devProjectIdSchema.safeParse((await context.params).id)
  if (!projectId.success) return notFound()

  const features = await findDevProjectFeatures(projectId.data)
  if (features.ok) return reply({ ok: true, features: [...features.value] })

  const { code } = features.error
  switch (code) {
    case "not_found":
      return notFound()
    // Un dépôt sans BRAINSTORM est une réponse, pas une panne : seule une nouvelle feature s'y propose.
    case "no_brainstorm":
      return reply({ ok: false, reason: code })
    case "unavailable":
      return reply({ ok: false, reason: code }, 503)
    default:
      return assertNever(code)
  }
}
