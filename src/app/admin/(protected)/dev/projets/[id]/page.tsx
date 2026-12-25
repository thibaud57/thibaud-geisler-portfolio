import { Suspense } from "react"
import { notFound } from "next/navigation"

import { DevProjectEditor } from "@/components/features/admin/dev/projects/DevProjectEditor"
import { DevProjectLinksCard } from "@/components/features/admin/dev/projects/DevProjectLinksCard"
import { FeaturesCardSkeleton } from "@/components/features/admin/dev/projects/FeaturesCard"
import {
  ProjectCardsCard,
  ProjectCardsCardSkeleton,
} from "@/components/features/admin/dev/projects/ProjectCardsCard"
import { ProjectFacts } from "@/components/features/admin/dev/projects/ProjectFacts"
import { SplittableFeaturesCard } from "@/components/features/admin/dev/projects/SplittableFeaturesCard"
import { AdminFormContent, AdminFormPage } from "@/components/layout/admin/AdminFormPage"
import { ADMIN_DEV_PROJECTS_PATH } from "@/lib/admin/routes"
import { DEV_PROJECTS_PAGE } from "@/lib/dev/dev-projects"
import type { TrackedFeature } from "@/lib/dev/features"
import { getCurrentUser } from "@/lib/get-current-user"
import { devProjectIdSchema, type DevProjectId } from "@/lib/ids"
import { findSyncedProjectActivity } from "@/server/dev/dev-runs"
import { readTrackedFeatures } from "@/server/dev/repo-features"
import {
  findDevProjectForAdmin,
  findDevProjectOptions,
  findPublicProjectOptions,
  findRepoOptions,
  type DevProjectOption,
  type DevProjectPageData,
  type ProjectActivity,
} from "@/server/queries/dev-projects"

const DEV_PROJECT_PAGE_SKELETON: readonly string[] = ["h-4", "h-12", "h-64", "h-64"]

interface RepoProject {
  readonly id: DevProjectId
  readonly name: string
  readonly repo: string
}

async function FeaturesSection({
  project,
  features,
  projectOptions,
  splittable,
}: {
  project: RepoProject
  features: Promise<readonly TrackedFeature[] | null>
  projectOptions: Promise<DevProjectOption[]>
  splittable: boolean
}) {
  const [read, options] = await Promise.all([features, projectOptions])
  return (
    <SplittableFeaturesCard
      project={project}
      features={read}
      projectOptions={options.filter(({ hasRepo }) => hasRepo)}
      splittable={splittable}
    />
  )
}

// Ni l'activité ni le dépôt ne sont attendus ici : chaque bloc le fait sous son `Suspense`, journal et champs
// s'affichent sans eux.
function RepoProgress({
  project,
  features,
  activity,
  projectOptions,
  splittable,
}: {
  project: RepoProject
  features: Promise<readonly TrackedFeature[] | null>
  activity: Promise<ProjectActivity>
  projectOptions: Promise<DevProjectOption[]>
  splittable: boolean
}) {
  return (
    <>
      <ProjectFacts features={features} activity={activity} />
      <Suspense fallback={<FeaturesCardSkeleton />}>
        <FeaturesSection
          project={project}
          features={features}
          projectOptions={projectOptions}
          splittable={splittable}
        />
      </Suspense>
    </>
  )
}

async function CardsSection({
  project,
  activity,
  projectOptions,
}: {
  project: { readonly id: DevProjectId; readonly archived: boolean }
  activity: Promise<ProjectActivity>
  projectOptions: Promise<DevProjectOption[]>
}) {
  const [{ cards }, options] = await Promise.all([activity, projectOptions])
  return <ProjectCardsCard project={project} cards={cards} projectOptions={options} />
}

async function LinksSection({
  project,
  activity,
}: {
  project: DevProjectPageData
  activity: Promise<ProjectActivity>
}) {
  return <DevProjectLinksCard project={project} counts={await activity} />
}

// Une lecture lancée avant d'être attendue : marquée lue, son rejet ne reste pas sans lecteur quand une autre attente
// lève avant elle. Qui l'attend reçoit toujours l'erreur.
function startRead<T>(read: Promise<T>): Promise<T> {
  read.catch(() => undefined)
  return read
}

async function DevProjectSection({ rawId }: { rawId: string }) {
  const id = devProjectIdSchema.safeParse(rawId)
  if (!id.success) notFound()
  const project = await findDevProjectForAdmin(id.data)
  if (project === null) notFound()
  // Ces lectures partent sans attendre les options du formulaire. L'activité ne se lit qu'une fois : faits, cards et
  // liens l'attendent chacun sous leur `Suspense`.
  const activity = startRead(findSyncedProjectActivity(project.id))
  const projectOptions = startRead(findDevProjectOptions())
  const tracked =
    project.repo === null
      ? null
      : {
          project: { id: project.id, name: project.name, repo: project.repo },
          features: startRead(
            readTrackedFeatures(
              project.repo,
              activity.then(({ cards }) => cards),
            ),
          ),
        }
  const [repoOptions, publicProjectOptions] = await Promise.all([
    findRepoOptions(project.repo),
    findPublicProjectOptions(project.id),
  ])
  const archived = project.status === "ARCHIVE"
  const links = <DevProjectLinksCard project={project} />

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
        links={
          project.repo === null ? (
            links
          ) : (
            <Suspense fallback={links}>
              <LinksSection project={project} activity={activity} />
            </Suspense>
          )
        }
      >
        {tracked === null ? null : (
          <RepoProgress
            {...tracked}
            activity={activity}
            projectOptions={projectOptions}
            splittable={!archived}
          />
        )}
        <Suspense fallback={<ProjectCardsCardSkeleton />}>
          <CardsSection
            project={{ id: project.id, archived }}
            activity={activity}
            projectOptions={projectOptions}
          />
        </Suspense>
      </DevProjectEditor>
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
