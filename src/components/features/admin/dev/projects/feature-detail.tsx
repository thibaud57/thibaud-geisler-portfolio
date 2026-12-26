import { FilePenLine, FileText } from "lucide-react"

import { headerBadge, type DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { RelatedLinksList } from "@/components/features/admin/detail/RelatedLinksList"
import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { ExternalUrl } from "@/components/features/admin/display/ExternalUrl"
import { ExternalRowLink } from "@/components/features/admin/table/ExternalRowLink"
import type { RelatedLink } from "@/lib/admin/related-links"
import { toLinkMarker } from "@/lib/crm/link-marker"
import { DEV_CARD_STATUS_LABELS, devCardRef } from "@/lib/dev/dev-cards"
import { githubFileUrl, githubFolderUrl } from "@/lib/dev/dev-projects"
import {
  FEATURE_FIELD_LABELS,
  FEATURE_STATE_ICONS,
  FEATURE_STATE_LABELS,
  PHASE_LABELS,
  subprojectLabel,
  SUBPROJECT_STATE_ICONS,
  SUBPROJECT_STATE_LABELS,
  type FeatureSubproject,
  type TrackedFeature,
} from "@/lib/dev/features"

/** Ouvre « Nouvelle session » sur une feature du projet, `null` pour une nouvelle. */
export type SplitFeature = (feature: string | null) => void

interface Context {
  readonly project: { readonly name: string; readonly repo: string }
  // `null` : le projet ne se découpe pas.
  readonly onSplit: SplitFeature | null
}

function subprojectLink(repo: string, subproject: FeatureSubproject): RelatedLink {
  const { card, number, planPath, specPath, state } = subproject
  const Icon = SUBPROJECT_STATE_ICONS[state]
  return {
    id: subproject.subproject,
    label: subprojectLabel(subproject),
    externalUrl: githubFileUrl(repo, specPath),
    meta: card ? `${devCardRef(card.number)} · ${DEV_CARD_STATUS_LABELS[card.status]}` : undefined,
    trailing: SUBPROJECT_STATE_LABELS[state],
    marker: toLinkMarker(Icon),
    actions:
      planPath === null ? undefined : (
        <ExternalRowLink
          href={githubFileUrl(repo, planPath)}
          label={`Ouvrir le plan ${number}`}
          icon={FileText}
        />
      ),
  }
}

export function buildFeatureDetail(
  { title, slug, phase, number, progress, splittable }: TrackedFeature,
  { project: { name, repo }, onSplit }: Context,
): DetailContent {
  const { state, done, total, subprojects, splitPending } = progress
  return {
    title,
    subtitle: number === null ? name : `${name} · ${PHASE_LABELS[phase]}, Feature ${number}`,
    badges: [headerBadge(state, FEATURE_STATE_LABELS, FEATURE_STATE_ICONS)],
    sections: [
      {
        title: "Liens",
        rows: [
          {
            label: "BRAINSTORM",
            value:
              phase === "SANS_FEATURE" ? null : (
                <ExternalUrl url={githubFileUrl(repo, "docs/BRAINSTORM.md")}>
                  BRAINSTORM.md
                </ExternalUrl>
              ),
          },
          {
            label: "Specs",
            value:
              total === 0 ? null : (
                <ExternalUrl url={githubFolderUrl(repo, `docs/superpowers/specs/${slug}`)}>
                  {slug}
                </ExternalUrl>
              ),
          },
        ],
      },
      {
        title: FEATURE_FIELD_LABELS.subprojects,
        meta: total === 0 ? undefined : `${done} sur ${total}`,
        rows: [
          {
            fullWidth: true,
            value:
              total === 0 ? (
                <EmptyNote>
                  {splitPending
                    ? "Découpage en attente de merge."
                    : "Pas encore découpée : aucune spec dans le dépôt."}
                </EmptyNote>
              ) : (
                <RelatedLinksList
                  links={subprojects.map((subproject) => subprojectLink(repo, subproject))}
                />
              ),
          },
        ],
      },
    ],
    actions:
      onSplit === null || !splittable
        ? []
        : [
            {
              key: "split",
              label: "Découper",
              variant: "outline",
              icon: FilePenLine,
              onClick: () => {
                onSplit(title)
              },
            },
          ],
  }
}
