import type { IconComponent } from "@/lib/icons"
import { tintedIcon } from "@/lib/tinted-icon"
import type { Tone } from "@/lib/tone"

/** Un indicateur qui compte : son glyphe, muet à zéro, prend le ton de son état au-dessus. */
export function countedCard(label: string, icon: IconComponent, tone: Tone) {
  // Teintés une fois : un composant créé au rendu serait remonté à chaque fois
  const idle = { label, icon: tintedIcon(icon, "muted") }
  const lit = { label, icon: tintedIcon(icon, tone) }
  return { idle, of: (count: number) => (count > 0 ? lit : idle) }
}
