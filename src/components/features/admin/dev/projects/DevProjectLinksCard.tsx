import { SiGithub } from "@icons-pack/react-simple-icons"
import { FilePenLine, FileText, Globe, ShieldCheck } from "lucide-react"

import { publicProjectLinks } from "@/components/features/admin/detail/public-project-links"
import { RelatedLinksCard } from "@/components/features/admin/detail/RelatedLinksCard"
import type { RelatedLink } from "@/lib/admin/related-links"
import { devAuditsPath, devSpecSessionsPath } from "@/lib/admin/routes"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { toLinkMarker } from "@/lib/crm/link-marker"
import { openFindingsText } from "@/lib/dev/audits"
import {
  DEV_PROJECT_FIELD_LABELS as LABELS,
  githubDocsUrl,
  githubRepoUrl,
} from "@/lib/dev/dev-projects"
import { SPEC_SESSIONS_PAGE } from "@/lib/dev/spec-sessions"
import { countOf } from "@/lib/text"
import type { DevProjectPageData, ProjectActivity } from "@/server/queries/dev-projects"

type WorkCounts = Pick<ProjectActivity, "sessionCount" | "auditCount" | "openFindings">

const sessionsMeta = ({ sessionCount }: WorkCounts): string =>
  sessionCount > 0 ? countOf(sessionCount, "session") : "Aucune session"

const auditsMeta = ({ auditCount, openFindings }: WorkCounts): string =>
  auditCount > 0
    ? joinParts(countOf(auditCount, "audit"), openFindingsText(openFindings))
    : "Aucun audit"

// Sans comptes, pendant leur lecture, les mêmes liens : leur ordre ne bouge pas à l'arrivée.
function workLinks({ id }: DevProjectPageData, counts: WorkCounts | undefined): RelatedLink[] {
  return [
    {
      id: "specs",
      href: devSpecSessionsPath(id),
      label: SPEC_SESSIONS_PAGE.title,
      ...(counts && { meta: sessionsMeta(counts) }),
      marker: toLinkMarker(FilePenLine),
    },
    {
      id: "audits",
      href: devAuditsPath(id),
      label: "Audits",
      ...(counts && { meta: auditsMeta(counts) }),
      marker: toLinkMarker(ShieldCheck),
    },
  ]
}

function linksOf(project: DevProjectPageData, counts: WorkCounts | undefined): RelatedLink[] {
  const { publicProjects, repo, siteUrl } = project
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
          ...workLinks(project, counts),
        ]),
  ]
}

interface Props {
  project: DevProjectPageData
  counts?: WorkCounts
}

export function DevProjectLinksCard({ project, counts }: Props) {
  return (
    <RelatedLinksCard
      title="Fiches rattachées"
      links={linksOf(project, counts)}
      emptyText="Aucune fiche rattachée."
    />
  )
}
