import { notFound } from "next/navigation"

import { DevProjectEditor } from "@/components/features/admin/dev/projects/DevProjectEditor"
import { AdminFormContent, AdminFormPage } from "@/components/layout/admin/AdminFormPage"
import { ADMIN_DEV_PROJECTS_PATH } from "@/lib/admin/routes"
import { DEV_PROJECTS_PAGE } from "@/lib/dev/dev-projects"
import { getCurrentUser } from "@/lib/get-current-user"
import { devProjectIdSchema } from "@/lib/ids"
import {
  findDevProjectForAdmin,
  findPublicProjectOptions,
  findRepoOptions,
} from "@/server/queries/dev-projects"

const DEV_PROJECT_PAGE_SKELETON: readonly string[] = ["h-4", "h-12", "h-64", "h-64"]

async function DevProjectSection({ rawId }: { rawId: string }) {
  const id = devProjectIdSchema.safeParse(rawId)
  if (!id.success) notFound()
  const project = await findDevProjectForAdmin(id.data)
  if (project === null) notFound()
  const [repoOptions, publicProjectOptions] = await Promise.all([
    findRepoOptions(project.repo),
    findPublicProjectOptions(project.id),
  ])

  return (
    <AdminFormContent
      breadcrumb={[
        { label: DEV_PROJECTS_PAGE.title, href: ADMIN_DEV_PROJECTS_PATH },
        { label: project.name },
      ]}
    >
      <DevProjectEditor
        project={project}
        repoOptions={repoOptions}
        publicProjectOptions={publicProjectOptions}
      />
    </AdminFormContent>
  )
}

export default async function AdminDevProjectPage({
  params,
}: PageProps<"/admin/dev/projets/[id]">) {
  await getCurrentUser()
  const { id } = await params

  return (
    <AdminFormPage skeleton={DEV_PROJECT_PAGE_SKELETON}>
      <DevProjectSection rawId={id} />
    </AdminFormPage>
  )
}
