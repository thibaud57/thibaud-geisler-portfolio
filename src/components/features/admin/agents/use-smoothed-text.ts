"use client"

import { useEffect, useRef, useState } from "react"

import { useReducedMotion } from "@/components/ui/motion-item"
import {
  displayedText,
  revealedLength,
  revealedText,
  SMOOTH_COMMIT_MS,
} from "@/lib/agent-jobs/smooth-text"

/**
 * Texte à afficher d'un message qui s'écrit : ses blocs sont révélés à vitesse régulière. Le texte présent au
 * montage (message fini, historique) est rendu entier, de même qu'un texte qui ne prolonge pas l'affiché.
 */
export function useSmoothedText(markdown: string): string {
  const reducedMotion = useReducedMotion()
  const [shown, setShown] = useState(markdown)
  const revealed = useRef(markdown)
  const committedAt = useRef(0)
  const grownAt = useRef<number | null>(null)
  const previousGap = useRef(0)
  // Départ du plus ancien bloc resté sans image
  const unpaintedSince = useRef<number | null>(null)

  useEffect(() => {
    const from = revealed.current
    const now = performance.now()
    if (markdown === from) {
      // Le montage sert de repère : un rejeu enchaîne son deuxième bloc aussitôt
      grownAt.current ??= now
      return
    }
    // Deux écarts courts de suite font un rejeu : seul, le dernier bloc d'un message peut suivre de près le précédent
    const gap = now - (grownAt.current ?? now)
    const sinceGrowth = Math.max(gap, previousGap.current)
    grownAt.current = now
    previousGap.current = gap
    // Un bloc arrivé sans image depuis le précédent garde son départ : au retour d'un onglet caché, tout le
    // retard part d'un coup
    const startedAt = unpaintedSince.current ?? now
    unpaintedSince.current = startedAt
    const whole = reducedMotion || displayedText(markdown, from) === markdown

    let frame = 0
    const step = (time: number) => {
      unpaintedSince.current = null
      if (time - committedAt.current >= SMOOTH_COMMIT_MS) {
        const length = whole
          ? markdown.length
          : revealedLength(
              { shown: from.length, total: markdown.length },
              // L'heure d'une image est celle de son début : elle peut précéder celle du bloc
              Math.max(0, time - startedAt),
              sinceGrowth,
            )
        const next = revealedText(markdown, length)
        revealed.current = next
        committedAt.current = time
        setShown(next)
        if (next.length >= markdown.length) return
      }
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)

    return () => {
      cancelAnimationFrame(frame)
    }
  }, [markdown, reducedMotion])

  return reducedMotion ? markdown : displayedText(markdown, shown)
}
