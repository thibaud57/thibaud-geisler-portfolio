import { mimeOf } from "@/lib/file-types"
import { getCurrentUser } from "@/lib/get-current-user"
import { activityReportIdSchema } from "@/lib/ids"
import { activityReportPdfFileName } from "@/lib/missions/activity-report-pdf-blocks"
import {
  loadActivityReportPdfData,
  renderActivityReportPdf,
} from "@/server/missions/activity-report-pdf"

type Context = RouteContext<"/admin/api/activity-reports/[id]/pdf">

const notFound = (): Response => Response.json({ code: "not_found" }, { status: 404 })

/** Fabrique le PDF du CRA à chaque appel : rien n'est stocké. */
export async function GET(_request: Request, { params }: Context): Promise<Response> {
  await getCurrentUser()

  const id = activityReportIdSchema.safeParse((await params).id)
  if (!id.success) return notFound()

  const data = await loadActivityReportPdfData(id.data)
  if (data === null) return notFound()

  const pdf = await renderActivityReportPdf(data)
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": mimeOf("pdf"),
      "Content-Disposition": `attachment; filename="${activityReportPdfFileName(data.month, data.clientName)}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
