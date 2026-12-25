import { enumFacet } from "@/components/features/admin/table/table-cells"
import type { RunStatus } from "@/generated/agent-os"
import { DevRunStatus } from "@/generated/prisma/browser"
import type { Facet } from "@/lib/admin/facets"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import { runStatusOf } from "@/lib/dev/card-runs"

/** La facette du statut d'un run de dev, carte, audit ou session. */
export const runStatusFacet = <T, FacetKey extends string>(
  key: FacetKey,
  label: string,
  pick: (row: T) => RunStatus | null,
): Facet<T, FacetKey> =>
  enumFacet(key, label, Object.values(DevRunStatus).map(runStatusOf), RUN_STATUS_LABELS, pick)
