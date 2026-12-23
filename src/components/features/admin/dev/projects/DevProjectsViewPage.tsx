import { DEV_PROJECT_SKELETON_WIDTHS } from "@/components/features/admin/dev/projects/dev-project-table-widths"
import { DevProjectsTable } from "@/components/features/admin/dev/projects/DevProjectsTable"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { ADMIN_DEV_PROJECT_NEW_PATH } from "@/lib/admin/routes"
import { DEV_PROJECTS_PAGE } from "@/lib/dev/dev-projects"
import { findDevProjectsForAdmin } from "@/server/queries/dev-projects"

async function DevProjectsSection() {
  const projects = await findDevProjectsForAdmin()
  return <DevProjectsTable projects={projects} />
}

export function DevProjectsViewPage() {
  return (
    <AdminListPage
      title={DEV_PROJECTS_PAGE.title}
      subtitle={DEV_PROJECTS_PAGE.subtitle}
      create={{ href: ADMIN_DEV_PROJECT_NEW_PATH, label: "Nouveau projet" }}
      skeletonWidths={DEV_PROJECT_SKELETON_WIDTHS}
    >
      <DevProjectsSection />
    </AdminListPage>
  )
}
