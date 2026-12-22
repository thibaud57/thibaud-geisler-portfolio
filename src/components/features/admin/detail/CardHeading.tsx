import type { ReactNode } from "react"

import { PHONE_COMPACT_BUTTONS } from "@/components/layout/admin/AdminPageShell"
import { CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

interface Props {
  title: ReactNode
  // Une phrase au plus.
  description?: ReactNode
  action?: ReactNode
  // Barre d'outils, sur toute la largeur sous le titre.
  children?: ReactNode
}

export function CardHeading({ title, description, action, children }: Props) {
  return (
    <CardHeader>
      <CardTitle>{title}</CardTitle>
      {description ? <CardDescription>{description}</CardDescription> : null}
      {action ? (
        <CardAction className={cn("flex items-center gap-2", PHONE_COMPACT_BUTTONS)}>
          {action}
        </CardAction>
      ) : null}
      {children ? <div className="col-span-full mt-2">{children}</div> : null}
    </CardHeader>
  )
}
