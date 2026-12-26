import { NewDevProjectForm } from "@/components/features/admin/dev/projects/NewDevProjectForm"
import { AdminFormContent, AdminFormPage } from "@/components/layout/admin/AdminFormPage"
import { ADMIN_DEV_PROJECTS_PATH } from "@/lib/admin/routes"
import { DEV_PROJECTS_PAGE } from "@/lib/dev/dev-projects"
import { getCurrentUser } from "@/lib/get-current-user"
import { findPublicProjectOptions, findRepoOptions } from "@/server/queries/dev-projects"

const NEW_DEV_PROJECT_SKELETON: readonly string[] = ["h-4", "h-14", "h-64"]

async function NewDevProjectSection() {
  const [repoOptions, publicProjectOptions] = await Promise.all([
    findRepoOptions(null),
    findPublicProjectOptions(null),
  ])

  return (
    <AdminFormContent
      breadcrumb={[
        { label: DEV_PROJECTS_PAGE.title, href: ADMIN_DEV_PROJECTS_PATH },
        { label: "Nouveau projet" },
      ]}
    >
      <NewDevProjectForm repoOptions={repoOptions} publicProjectOptions={publicProjectOptions} />
    </AdminFormContent>
  )
}

export default async function NewDevProjectPage() {
  await getCurrentUser()

  return (
    <AdminFormPage skeleton={NEW_DEV_PROJECT_SKELETON}>
      <NewDevProjectSection />
    </AdminFormPage>
  )
}
