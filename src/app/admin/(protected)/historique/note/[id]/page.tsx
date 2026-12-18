import { notFound, redirect } from "next/navigation"

import { engagementPagePath } from "@/lib/admin/routes"
import { getCurrentUser } from "@/lib/get-current-user"
import { engagementNoteIdSchema } from "@/lib/ids"
import { findEngagementNoteForAdmin } from "@/server/queries/engagements"

// Une note n'a pas de page : le lien du fil d'un run mène à la fiche de son engagement, ou rend 404 si la note a été supprimée.
export default async function AdminEngagementNotePage({
  params,
}: PageProps<"/admin/historique/note/[id]">) {
  await getCurrentUser()
  const id = engagementNoteIdSchema.safeParse((await params).id)
  if (!id.success) notFound()
  const note = await findEngagementNoteForAdmin(id.data)
  if (note === null) notFound()

  redirect(engagementPagePath(note.opportunityId))
}
