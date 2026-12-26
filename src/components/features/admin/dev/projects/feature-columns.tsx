import type { TableCardColumn } from "@/components/features/admin/detail/TableCard"
import { enumBadge } from "@/components/features/admin/display/badges"
import { ProgressCircle } from "@/components/features/admin/display/ProgressCircle"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { truncatedCell } from "@/components/features/admin/table/table-cells"
import {
  FEATURE_FIELD_LABELS as LABELS,
  FEATURE_STATE_ICONS,
  FEATURE_STATE_LABELS,
  subprojectsRingLabel,
  type TrackedFeature,
} from "@/lib/dev/features"

export type FeatureRow = TrackedFeature & { readonly id: string }

const WIDTHS = {
  feature: 208,
  state: 128,
  subprojects: 112,
  next: 296,
  cards: 80,
} as const

export const FEATURE_COLUMNS: readonly TableCardColumn<FeatureRow>[] = [
  {
    key: "feature",
    header: LABELS.feature,
    width: WIDTHS.feature,
    cell: ({ title, number }) => (
      <TitleCell title={title} subtitle={number === null ? null : `Feature ${number}`} />
    ),
  },
  {
    key: "state",
    header: LABELS.state,
    width: WIDTHS.state,
    cell: ({ progress }) => enumBadge(progress.state, FEATURE_STATE_LABELS, FEATURE_STATE_ICONS),
  },
  {
    key: "subprojects",
    header: LABELS.subprojects,
    width: WIDTHS.subprojects,
    align: "end",
    cell: ({ progress }) =>
      progress.total === 0 ? null : (
        <ProgressCircle
          value={progress.done}
          max={progress.total}
          label={subprojectsRingLabel(progress)}
        />
      ),
  },
  {
    key: "next",
    header: LABELS.next,
    width: WIDTHS.next,
    cell: ({ progress }) => truncatedCell(progress.next),
  },
  {
    key: "cards",
    header: LABELS.cards,
    width: WIDTHS.cards,
    align: "end",
    cell: ({ progress }) => (progress.openCards === 0 ? null : progress.openCards),
  },
]
