import { Suspense } from "react"

import {
  FactCard,
  FactGrid,
  FactValueSkeleton,
  StackedValue,
} from "@/components/features/admin/display/FactCard"
import { DEV_PROJECT_FIELD_LABELS } from "@/lib/dev/dev-projects"
import { phaseProgress, type TrackedFeature } from "@/lib/dev/features"
import {
  currentFeatureLines,
  kanbanLines,
  lastAuditLines,
  phaseFactLines,
} from "@/lib/dev/project-facts"
import type { ProjectActivity } from "@/server/queries/dev-projects"

const LABELS = {
  features: DEV_PROJECT_FIELD_LABELS.features,
  current: DEV_PROJECT_FIELD_LABELS.current,
  kanban: "Kanban",
  audit: "Dernier audit",
} as const

interface Props {
  // `null` : la lecture du dépôt a échoué.
  features: Promise<readonly TrackedFeature[] | null>
  activity: Promise<ProjectActivity>
}

async function FeatureFacts({ features }: Pick<Props, "features">) {
  const read = await features
  return (
    <>
      <FactCard label={LABELS.features}>
        <StackedValue lines={read && phaseFactLines(phaseProgress(read))} />
      </FactCard>
      <FactCard label={LABELS.current}>
        <StackedValue lines={read && currentFeatureLines(read)} />
      </FactCard>
    </>
  )
}

async function ActivityFacts({ activity }: Pick<Props, "activity">) {
  const { cards, lastAudit, openFindings } = await activity
  return (
    <>
      <FactCard label={LABELS.kanban}>
        <StackedValue lines={kanbanLines(cards)} />
      </FactCard>
      <FactCard label={LABELS.audit}>
        <StackedValue lines={lastAuditLines(lastAudit, openFindings)} />
      </FactCard>
    </>
  )
}

const factSkeletons = (...labels: readonly string[]) =>
  labels.map((label) => (
    <FactCard key={label} label={label}>
      <FactValueSkeleton />
    </FactCard>
  ))

/** Les quatre faits d'un projet : ceux que le dépôt donne n'en retiennent pas ceux de la base. */
export function ProjectFacts({ features, activity }: Props) {
  return (
    <FactGrid>
      <Suspense fallback={factSkeletons(LABELS.features, LABELS.current)}>
        <FeatureFacts features={features} />
      </Suspense>
      <Suspense fallback={factSkeletons(LABELS.kanban, LABELS.audit)}>
        <ActivityFacts activity={activity} />
      </Suspense>
    </FactGrid>
  )
}
