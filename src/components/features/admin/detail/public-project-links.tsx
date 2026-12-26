import { FolderKanban } from "lucide-react"

import type { RelatedLink } from "@/lib/admin/related-links"
import { toLinkMarker } from "@/lib/crm/link-marker"
import { PROJECT_STATUS_LABELS } from "@/lib/projects"
import type { PublicProjectLink } from "@/server/queries/public-project-link"

export const publicProjectLinks = (projects: readonly PublicProjectLink[]): RelatedLink[] =>
  projects.map(({ id, href, title, status }) => ({
    id,
    href,
    label: title,
    meta: `Projet public · ${PROJECT_STATUS_LABELS[status]}`,
    marker: toLinkMarker(FolderKanban),
  }))
