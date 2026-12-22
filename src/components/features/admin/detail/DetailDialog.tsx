"use client"

import { Fragment, useState, type ReactNode } from "react"
import { Pencil } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { AssetTileLink } from "@/components/features/admin/detail/AssetTileLink"
import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import { EnumBadge } from "@/components/features/admin/display/EnumBadge"
import { TitledBlock } from "@/components/features/admin/display/TitledBlock"
import { SCROLLING_DIALOG_CLASS } from "@/components/features/admin/form/FormDialog"
import { Separator } from "@/components/ui/separator"
import type { IconComponent } from "@/lib/icons"
import { cn } from "@/lib/utils"

export interface DetailRow {
  // Omis quand le titre de la section nomme déjà le champ, seul cas où le répéter serait du bruit.
  label?: string
  // null ou undefined : la valeur absente, rendue en tiret muted ici et pas par chaque écran.
  value: ReactNode
  // Texte long ou liste de fiches liées seulement : tout autre champ tient dans une colonne.
  fullWidth?: boolean
}

export interface DetailSection {
  title?: string
  // Affiché à droite du titre, sur sa ligne de base (« 1 sur 3 » pour des points résolus).
  meta?: string
  rows: readonly DetailRow[]
}

// Un bloc qui pose lui-même son `TitledBlock` : le bouton de son titre partage l'état de son contenu.
export interface DetailBlock {
  block: ReactNode
}

export interface DetailBadge {
  label: string
  icon?: IconComponent | null
}

// Action d'un run lancé depuis la fiche, entre « Fermer » et « Modifier ».
export interface DetailAction {
  key: string
  label: string
  icon: IconComponent
  // `destructive` pour ce qui arrête ou abandonne un run.
  variant: "outline" | "destructive"
  // Appelé après la fermeture, comme `onEdit` : une confirmation peut alors s'ouvrir.
  onClick: () => void
}

// Fichier à télécharger depuis la fiche, après les actions et avant « Modifier » : la vue reste ouverte.
export interface DetailLinkAction {
  key: string
  label: string
  icon: IconComponent
  href: string
  download?: true
}

// L'en-tête ne reçoit que des données : chaque vue détail le rend à l'identique, sans JSX propre à un écran.
export interface DetailContent {
  // Image d'identité (logo d'entreprise, couverture de projet) : une tuile neutre quand le fichier manque.
  image?: { assetKey: string | null }
  title: string
  // Le slug pour une fiche qui en a un (entreprise, projet, tag), sinon une précision courte (poste, rôle, date).
  subtitle?: string
  // Statut d'abord, puis nature ou catégorie. null est ignoré, pour un statut facultatif.
  badges?: readonly (DetailBadge | null)[]
  sections: readonly (DetailSection | DetailBlock)[]
  // Appelé après la fermeture : le composant ignore s'il s'agit d'une navigation ou de l'ouverture d'une autre modale.
  onEdit?: () => void
  actions?: readonly DetailAction[]
  linkActions?: readonly DetailLinkAction[]
}

export function headerBadge<V extends string>(
  value: V | null,
  labels: Record<V, string>,
  icons?: Record<V, IconComponent | null>,
): DetailBadge | null {
  return value ? { label: labels[value], icon: icons?.[value] ?? null } : null
}

interface Props {
  detail: DetailContent | null
  onOpenChange: (open: boolean) => void
  // Fermeture avant « Modifier » ou une action, distincte d'un rejet de la modale.
  closeThen: (next: () => void) => void
}

export function DetailDialog({ detail, onOpenChange, closeThen: closeThenFromOwner }: Props) {
  // Le contenu doit rester affiché pendant l'animation de fermeture (le consommateur remet
  // `detail` à `null` dès le clic) : sans ce cache, la modale se viderait avant d'avoir disparu.
  const [shown, setShown] = useState<DetailContent | null>(null)
  if (detail && detail !== shown) setShown(detail)

  // `detail` est déjà `null` pendant l'animation de fermeture : un second clic ne relance rien.
  function closeThen(next: () => void) {
    if (detail !== null) closeThenFromOwner(next)
  }

  if (!shown) return null

  const badges = shown.badges?.filter((badge) => badge !== null) ?? []

  return (
    <Dialog open={detail !== null} onOpenChange={onOpenChange}>
      {/* Radix saute les liens et focaliserait le premier déclencheur d'infobulle d'une valeur :
          l'infobulle s'ouvrirait seule et le premier Échap la fermerait au lieu de la modale. */}
      <DialogContent
        className={SCROLLING_DIALOG_CLASS}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus()
        }}
      >
        <DialogHeader className="shrink-0 flex-row flex-wrap items-center gap-3 sm:flex-nowrap">
          {shown.image ? (
            <div className="shrink-0">
              <AssetTileLink assetKey={shown.image.assetKey} name={shown.title} />
            </div>
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <DialogTitle>{shown.title}</DialogTitle>
            {shown.subtitle ? <DialogDescription>{shown.subtitle}</DialogDescription> : null}
          </div>
          {/* En haut à droite, contre la croix de fermeture ; au téléphone, sous le titre. */}
          {badges.length > 0 ? (
            <div className="flex shrink-0 flex-wrap gap-2 self-start max-sm:basis-full sm:justify-end">
              {badges.map((badge) => (
                <EnumBadge
                  key={badge.label}
                  label={badge.label}
                  icon={badge.icon ?? null}
                  variant="outline"
                  meta
                />
              ))}
            </div>
          ) : null}
        </DialogHeader>
        {/* overflow-x-hidden : une ligne cliquable étend son fond de survol en marge négative, ce
            qui vaudrait une barre horizontale à une zone qui ne défile que verticalement. */}
        <DialogBody className="flex flex-col gap-4 overflow-x-hidden">
          {shown.sections.map((section, index) => (
            <Fragment key={index}>
              {index > 0 ? <Separator /> : null}
              {"block" in section ? (
                section.block
              ) : (
                <TitledBlock title={section.title} meta={section.meta} count={section.rows.length}>
                  {section.rows.map((row, rowIndex) => (
                    <div
                      key={rowIndex}
                      className={cn(
                        "flex min-w-0 flex-col gap-1.5",
                        row.fullWidth && "sm:col-span-full",
                      )}
                    >
                      {/* Consulter puis modifier doit montrer le même mot, à la même taille. */}
                      {row.label ? (
                        <span className="text-sm leading-none font-medium">{row.label}</span>
                      ) : null}
                      <span className="text-sm wrap-break-word">{row.value ?? <EmptyValue />}</span>
                    </div>
                  ))}
                </TitledBlock>
              )}
            </Fragment>
          ))}
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Fermer
            </Button>
          </DialogClose>
          {shown.actions?.map((action) => (
            <Button
              key={action.key}
              type="button"
              variant={action.variant}
              onClick={() => {
                closeThen(action.onClick)
              }}
            >
              <action.icon aria-hidden data-icon="inline-start" />
              {action.label}
            </Button>
          ))}
          {shown.linkActions?.map((action) => (
            <Button key={action.key} variant="outline" asChild>
              <a href={action.href} download={action.download}>
                <action.icon aria-hidden data-icon="inline-start" />
                {action.label}
              </a>
            </Button>
          ))}
          {shown.onEdit ? (
            <Button
              type="button"
              onClick={() => {
                if (shown.onEdit) closeThen(shown.onEdit)
              }}
            >
              <Pencil aria-hidden data-icon="inline-start" />
              Modifier
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
