import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { ProgressCircle } from "@/components/features/admin/display/ProgressCircle"
import { phaseRingLabel, ringPhases, type PhaseProgress } from "@/lib/dev/features"

/** Un anneau par phase de la BRAINSTORM, chacune comptée seule. */
export function PhaseRings({ phases }: { phases: readonly PhaseProgress[] }) {
  const rings = ringPhases(phases)
  if (rings.length === 0) return <EmptyValue />

  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      {rings.map((ring) => (
        <ProgressCircle
          key={ring.phase}
          value={ring.done}
          max={ring.total}
          label={phaseRingLabel(ring)}
        />
      ))}
    </span>
  )
}
