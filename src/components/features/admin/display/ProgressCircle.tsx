import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"
import { cn } from "@/lib/utils"

const RADIUS = 8
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

// 20px dans une cellule ou un en-tête de carte ; 16px sur une ligne de texte `xs` (pied d'une carte du board).
const SIZE_CLASS = { md: "size-5", sm: "size-4" } as const

interface Props {
  value: number
  // Strictement positif : jours vendus d'une phase, au moins une demi-journée.
  max: number
  // L'anneau ne montre pas le chiffre : l'infobulle et le lecteur d'écran le portent.
  label: string
  size?: keyof typeof SIZE_CLASS
  className?: string
  focusable?: boolean
}

/** Part de `value` sur `max` en anneau, vert jusqu'à `max`, orange et plein au-delà. */
export function ProgressCircle({ value, max, label, size = "md", className, focusable }: Props) {
  const filled = CIRCUMFERENCE * Math.min(value / max, 1)

  return (
    // `align-middle` : dans une cellule de texte, l'anneau se centre sur la ligne au lieu de se poser sur sa ligne de base.
    <FocusableTooltip
      label={label}
      focusable={focusable}
      className={cn("align-middle", value > max ? "text-warning" : "text-success", className)}
    >
      <svg viewBox="0 0 20 20" className={cn(SIZE_CLASS[size], "-rotate-90")} aria-hidden>
        {/* Piste à 20 % de la couleur de l'arc, convention Tremor du design system. */}
        <circle
          cx="10"
          cy="10"
          r={RADIUS}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.2}
          strokeWidth="3"
        />
        {value > 0 ? (
          <circle
            cx="10"
            cy="10"
            r={RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={`${filled} ${CIRCUMFERENCE}`}
          />
        ) : null}
      </svg>
    </FocusableTooltip>
  )
}
