import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

interface Props {
  title: string
  subtitle?: string
  actions?: ReactNode
  className?: string
  children?: ReactNode
}

export const ADMIN_PAGE_PADDING = "px-4 py-6 md:px-6 lg:py-8"
// Miroir du padding horizontal d'ADMIN_PAGE_PADDING, à garder synchrone.
export const ADMIN_PAGE_BLEED = "-mx-4 px-4 md:-mx-6 md:px-6"

// Au téléphone, un libellé `data-compact-label` passe en sr-only : le bouton se réduit à son icône, carré à la hauteur de son palier.
// Le sélecteur ne vise pas `data-slot=button` : un déclencheur de dialog ou de menu le remplace par le sien.
// Un bouton qui garde une pastille de compteur (`data-slot=badge`) est exclu : il garde sa largeur.
export const PHONE_COMPACT_BUTTONS =
  "max-sm:[&_[data-compact-label]]:sr-only max-sm:[&_:is(button,a):has(>[data-compact-label]):not(:has(>[data-slot=badge]))]:aspect-square max-sm:[&_:is(button,a):has(>[data-compact-label]):not(:has(>[data-slot=badge]))]:px-0"

export function CompactLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span data-compact-label className={className}>
      {children}
    </span>
  )
}

// Hauteur de l'écran moins l'en-tête admin (h-14) : un board la remplit, ses colonnes défilent chacune, jamais la page.
export const ADMIN_FULL_HEIGHT_CLASS = "h-[calc(100svh-3.5rem)]"

export const ADMIN_HEADER_ACTIONS_CLASS = "inline-flex flex-wrap items-center justify-end gap-2"

// font-sans et font-semibold sont nécessaires : @layer base pose font-display et font-bold sur h1,
// qu'une utilitaire de taille seule n'écrase pas
export const ADMIN_SCREEN_TITLE_CLASS = "font-sans text-2xl font-semibold tracking-tight"

export function AdminPageShell({ title, subtitle, actions, className, children }: Props) {
  return (
    <div className={cn("flex w-full flex-col gap-4", ADMIN_PAGE_PADDING, className)}>
      <div className={cn("flex flex-wrap items-start gap-4", PHONE_COMPACT_BUTTONS)}>
        <div className="flex min-w-60 flex-1 flex-col gap-2">
          <h1 className={ADMIN_SCREEN_TITLE_CLASS}>{title}</h1>
          {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </div>
  )
}
