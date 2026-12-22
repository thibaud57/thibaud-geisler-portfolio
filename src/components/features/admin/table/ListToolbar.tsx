import type { ReactNode } from "react"

import { SearchInput } from "@/components/features/admin/table/SearchInput"
import { PHONE_COMPACT_BUTTONS } from "@/components/layout/admin/AdminPageShell"
import { cn } from "@/lib/utils"

interface Props {
  search: { value: string; onChange: (value: string) => void; placeholder: string }
  columns?: ReactNode
  filters?: ReactNode
  // Calé à droite : la bascule de vue d'une card.
  end?: ReactNode
}

export function ListToolbar({ search, columns, filters, end }: Props) {
  return (
    <div className={cn("flex items-center gap-2 sm:flex-wrap", PHONE_COMPACT_BUTTONS)}>
      <SearchInput {...search} />
      {columns}
      {filters}
      {end ? <div className="ml-auto flex shrink-0 items-center">{end}</div> : null}
    </div>
  )
}
