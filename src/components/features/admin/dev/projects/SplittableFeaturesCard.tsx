"use client"

import { useCallback, useState, type ComponentProps } from "react"

import { FeaturesCard } from "@/components/features/admin/dev/projects/FeaturesCard"
import type { SplitPreset } from "@/components/features/admin/dev/specs/NewSpecSessionDialog"
import { OpeningSpecSessionDialog } from "@/components/features/admin/dev/specs/OpeningSpecSessionDialog"
import type { DevProjectOption } from "@/server/queries/dev-projects"

type Props = Pick<ComponentProps<typeof FeaturesCard>, "project" | "features"> & {
  // Les seuls projets qui ont un dépôt.
  projectOptions: readonly DevProjectOption[]
  // Faux sur un projet archivé, que le formulaire ne propose pas.
  splittable: boolean
}

/** La card Features avec le formulaire d'un découpage, un seul pour son bouton et ses fiches. */
export function SplittableFeaturesCard({ project, features, projectOptions, splittable }: Props) {
  const [split, setSplit] = useState<SplitPreset | null>(null)
  const openSplit = useCallback(
    (feature: string | null) => {
      setSplit({ kind: "split", projectId: project.id, feature })
    },
    [project.id],
  )

  return (
    <>
      <FeaturesCard project={project} features={features} onSplit={splittable ? openSplit : null} />
      <OpeningSpecSessionDialog
        projectOptions={projectOptions}
        preset={split}
        open={split !== null}
        onOpenChange={(open) => {
          if (!open) setSplit(null)
        }}
      />
    </>
  )
}
