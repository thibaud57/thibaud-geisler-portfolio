import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"
import type { DevCardPriority, WorkstreamPriority } from "@/generated/prisma/client"
import { WORKSTREAM_PRIORITY_ICONS, WORKSTREAM_PRIORITY_LABELS } from "@/lib/missions/workstreams"

// Le glyphe seul suffit sur une carte étroite : le libellé passe dans l'infobulle et le nom accessible.
export function PriorityGlyph({ priority }: { priority: WorkstreamPriority | DevCardPriority }) {
  const Icon = WORKSTREAM_PRIORITY_ICONS[priority]
  if (!Icon) return null
  return (
    <FocusableTooltip
      label={`Priorité : ${WORKSTREAM_PRIORITY_LABELS[priority]}`}
      // Les barres du signal partent du bas à gauche de leur boîte : la marge droite compense le vide
      // qu'elles y laissent, le décalage haut les pose sur la ligne de base du titre.
      className="mt-0.5 -mr-1 shrink-0"
    >
      {/* À la taille de l'anneau des tâches, sa couleur venant de la table des priorités. */}
      <Icon aria-hidden className="size-4" />
    </FocusableTooltip>
  )
}
