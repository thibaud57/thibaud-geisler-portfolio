import "server-only"

import type { Route } from "next"

import type { ProjectStatus } from "@/generated/prisma/client"
import { detailHref } from "@/lib/admin/detail-links"
import { ADMIN_PROJECTS_PATH } from "@/lib/admin/routes"
import { projectIdSchema, type ProjectId } from "@/lib/ids"

export interface PublicProjectLink {
  readonly id: ProjectId
  readonly title: string
  readonly status: ProjectStatus
  readonly href: Route
}

export const toPublicProjectLink = (project: {
  id: string
  titleFr: string
  status: ProjectStatus
}): PublicProjectLink => ({
  id: projectIdSchema.parse(project.id),
  title: project.titleFr,
  status: project.status,
  href: detailHref(ADMIN_PROJECTS_PATH, project.id),
})
