import { getCurrentUser } from "@/lib/get-current-user"
import { recordRefsSchema, type RecordLabelsResponse } from "@/lib/schemas/record-labels"
import { findRecordLabels } from "@/server/mcp/record-labels"

const NO_STORE = { "Cache-Control": "no-store" } as const

/** Noms des fiches qu'un fil d'agent cite. Une route et non une Server Action : la lecture se répète à chaque nouvelle fiche. */
export async function GET(request: Request): Promise<Response> {
  await getCurrentUser()

  const refs = recordRefsSchema.safeParse(new URL(request.url).searchParams.getAll("ref"))
  if (!refs.success) return new Response(null, { status: 400, headers: NO_STORE })

  const body: RecordLabelsResponse = {
    labels: Object.fromEntries(await findRecordLabels(refs.data)),
  }
  return Response.json(body, { headers: NO_STORE })
}
