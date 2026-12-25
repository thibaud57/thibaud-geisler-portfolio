import { SiGithub } from "@icons-pack/react-simple-icons"
import { FileText, Globe } from "lucide-react"

import { publicProjectLinks } from "@/components/features/admin/detail/public-project-links"
import { RelatedLinksCard } from "@/components/features/admin/detail/RelatedLinksCard"
import type { RelatedLink } from "@/lib/admin/related-links"
import { toLinkMarker } from "@/lib/crm/link-marker"
import {
  DEV_PROJECT_FIELD_LABELS as LABELS,
  githubDocsUrl,
  githubRepoUrl,
} from "@/lib/dev/dev-projects"
import type { DevProjectPageData } from "@/server/queries/dev-projects"

function linksOf({ publicProjects, repo, siteUrl }: DevProjectPageData): RelatedLink[] {
  return [
    ...(siteUrl === null
      ? []
      : [
          {
            id: "site",
            externalUrl: siteUrl,
            label: siteUrl.replace("https://", ""),
            meta: LABELS.site,
            marker: toLinkMarker(Globe),
          },
        ]),
    ...publicProjectLinks(publicProjects),
    ...(repo === null
      ? []
      : [
          {
            id: "repo",
            externalUrl: githubRepoUrl(repo),
            label: repo,
            meta: "Dépôt GitHub",
            marker: toLinkMarker(SiGithub),
          },
          {
            id: "docs",
            externalUrl: githubDocsUrl(repo),
            label: "Docs du dépôt",
            meta: "Dossier docs sur GitHub",
            marker: toLinkMarker(FileText),
          },
        ]),
  ]
}

export function DevProjectLinksCard({ project }: { project: DevProjectPageData }) {
  return (
    <RelatedLinksCard
      title="Fiches rattachées"
      links={linksOf(project)}
      emptyText="Aucune fiche rattachée."
    />
  )
}
