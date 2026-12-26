import { DEV_PROJECT_SKELETON_WIDTHS } from "@/components/features/admin/dev/projects/dev-project-table-widths"
import { DevProjectsTable } from "@/components/features/admin/dev/projects/DevProjectsTable"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { ADMIN_DEV_PROJECT_NEW_PATH } from "@/lib/admin/routes"
import { openCardCount } from "@/lib/dev/dev-cards"
import { DEV_PROJECTS_PAGE } from "@/lib/dev/dev-projects"
import { repoProgressOf } from "@/lib/dev/project-facts"
import type { DevProjectId } from "@/lib/ids"
import { readTrackedFeatures } from "@/server/dev/repo-features"
import { findFeatureCardsByProject } from "@/server/queries/dev-cards"
import { findDevProjectsForAdmin } from "@/server/queries/dev-projects"

async function DevProjectsSection() {
  const [projects, cards] = await Promise.all([
    findDevProjectsForAdmin(),
    findFeatureCardsByProject(),
  ])
  const cardsOf = (id: DevProjectId) => cards.get(id) ?? []
  // Les dépôts ne sont pas attendus : la liste part avec la base, chaque ligne reçoit ensuite le sien.
  const progressReads = new Map(
    projects.flatMap(({ id, repo }) =>
      repo === null
        ? []
        : [[id, readTrackedFeatures(repo, cardsOf(id)).then(repoProgressOf)] as const],
    ),
  )

  return (
    <DevProjectsTable
      projects={projects.map((project) => ({
        ...project,
        openCards: openCardCount(cardsOf(project.id)),
      }))}
      progressReads={progressReads}
    />
  )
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
