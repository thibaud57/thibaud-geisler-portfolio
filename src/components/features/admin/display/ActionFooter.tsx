import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { DialogClose, DialogFooter } from "@/components/ui/dialog"
import type { IconComponent } from "@/lib/icons"

export interface FooterAction {
  readonly key: string
  readonly label: string
  readonly icon?: IconComponent
  // `destructive` pour ce qui arrête ou abandonne.
  readonly variant?: "outline" | "destructive"
  readonly disabled?: boolean
  readonly onClick: () => void
}

interface Props {
  closeLabel: string
  actions?: readonly FooterAction[] | undefined
  children: ReactNode
  className?: string
}

export function ActionFooter({ closeLabel, actions = [], children, className }: Props) {
  return (
    <DialogFooter className={className}>
      <DialogClose asChild>
        <Button type="button" variant="outline">
          {closeLabel}
        </Button>
      </DialogClose>
      {actions.map(({ key, label, icon: Icon, variant = "outline", disabled, onClick }) => (
        <Button key={key} type="button" variant={variant} disabled={disabled} onClick={onClick}>
          {Icon ? <Icon aria-hidden data-icon="inline-start" /> : null}
          {label}
        </Button>
      ))}
      {children}
    </DialogFooter>
  )
}
