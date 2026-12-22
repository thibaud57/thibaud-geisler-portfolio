import { createElement } from "react"

import type { IconComponent } from "@/lib/icons"
import { keysOf } from "@/lib/keys-of"
import { TONE_TEXT_CLASS, type Tone } from "@/lib/tone"
import { cn } from "@/lib/utils"

// Le token colore le glyphe seul, jamais le texte ni le fond de ce qui le porte.
export function tintedIcon(icon: IconComponent, tone: Tone): IconComponent {
  return function TintedIcon({ className, ...props }) {
    return createElement(icon, { ...props, className: cn(className, TONE_TEXT_CLASS[tone]) })
  }
}

// La table des glyphes d'une énumération d'état : badge, colonne de kanban et option de liste lisent la même.
export function tintedIcons<K extends string>(
  icons: Record<K, readonly [IconComponent, Tone]>,
): Record<K, IconComponent> {
  return Object.fromEntries(
    keysOf(icons).map((value) => {
      const [icon, tone] = icons[value]
      return [value, tintedIcon(icon, tone)]
    }),
  ) as Record<K, IconComponent> // `fromEntries` perd les clés, que `icons` énumère toutes.
}
