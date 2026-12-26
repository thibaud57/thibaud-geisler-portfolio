import type { ReactNode } from "react"

import type { FooterAction } from "@/components/features/admin/display/ActionFooter"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import {
  ADMIN_SCREEN_TITLE_CLASS,
  CompactLabel,
  PHONE_COMPACT_BUTTONS,
} from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface HeadingProps {
  leading: ReactNode
  title: string
  badges?: ReactNode
  subtitle: ReactNode
}

interface Props extends HeadingProps {
  actions: ReactNode
}

export function HeaderSubtitle({ children }: { children: string }) {
  return (
    <p className="flex min-w-0 text-sm text-muted-foreground">
      <TruncateTooltip className="min-w-0">{children}</TruncateTooltip>
    </p>
  )
}

/** Les gestes d'une page sur sa fiche, réduits à leur glyphe au téléphone. */
export function HeaderActions({ actions }: { actions: readonly FooterAction[] }) {
  return actions.map(({ key, label, icon: Icon, variant = "outline", disabled, onClick }) => (
    <Button
      key={key}
      type="button"
      variant={variant}
      size="sm"
      disabled={disabled}
      onClick={onClick}
    >
      {Icon ? <Icon data-icon="inline-start" /> : null}
      <CompactLabel>{label}</CompactLabel>
    </Button>
  ))
}

// Seul `h1` de la page : le nom de la fiche.
export function RecordHeading({ leading, title, badges, subtitle }: HeadingProps) {
  return (
    <div className="flex min-w-60 flex-1 items-center gap-3">
      {leading}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className={ADMIN_SCREEN_TITLE_CLASS}>{title}</h1>
          {badges}
        </div>
        {subtitle}
      </div>
    </div>
  )
}

export function RecordPageHeader({ actions, ...heading }: Props) {
  return (
    <div className="flex flex-wrap items-start gap-4">
      <RecordHeading {...heading} />
      {/* Jamais coupé : le groupe passe entier à la ligne quand la place manque. */}
      <div className={cn("flex max-w-full flex-nowrap items-center gap-2", PHONE_COMPACT_BUTTONS)}>
        {actions}
      </div>
    </div>
  )
}
