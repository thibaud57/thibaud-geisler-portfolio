"use client"

import type { Route } from "next"
import { type ReactNode, useRef } from "react"
import { Save } from "lucide-react"
import Link from "next/link"

import { ADMIN_PAGE_BLEED, PHONE_COMPACT_BUTTONS } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { useIsStuck } from "@/hooks/use-is-stuck"
import { cn } from "@/lib/utils"

// La hauteur de la barre et le haut d'une colonne collée sous elle (la barre, puis l'écart de la page) vont ensemble.
const BAR_HEIGHT = "min-h-14"
export const BELOW_FORM_BAR = "lg:top-18"

interface Props<T extends string> {
  children: ReactNode
  cancelHref: Route<T>
  pending: boolean
  // Formulaire visé quand la barre se rend hors de sa balise.
  formId?: string
  actions?: ReactNode
}

// Barre collante d'un formulaire en page, sur une ligne dès lg ; -my-3 compense py-3 au repos.
export function FormBar<T extends string>({
  children,
  cancelHref,
  pending,
  formId,
  actions,
}: Props<T>) {
  const barRef = useRef<HTMLDivElement>(null)
  const stuck = useIsStuck(barRef)

  return (
    <div
      ref={barRef}
      className={cn(
        "sticky top-0 z-10 flex flex-wrap items-center justify-between gap-4",
        BAR_HEIGHT,
        "-my-3 py-3",
        ADMIN_PAGE_BLEED,
        "bg-background/80",
        "backdrop-blur after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-border after:opacity-0",
        stuck && "after:opacity-100",
        "lg:flex-nowrap",
      )}
    >
      {children}
      <div className={cn("flex flex-wrap items-center gap-2 lg:shrink-0", PHONE_COMPACT_BUTTONS)}>
        {actions}
        <Button type="button" variant="ghost" asChild>
          <Link href={cancelHref}>Annuler</Link>
        </Button>
        <Button type="submit" form={formId} disabled={pending}>
          <Save aria-hidden data-icon="inline-start" />
          {pending ? "Enregistrement..." : "Enregistrer"}
        </Button>
      </div>
    </div>
  )
}
