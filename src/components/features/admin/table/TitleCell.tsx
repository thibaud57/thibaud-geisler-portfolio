import type { ReactNode } from "react"

import { StackedCell } from "@/components/features/admin/table/StackedCell"

interface Props {
  title: string
  subtitle?: string | null
  mono?: boolean
  leading?: ReactNode
}

export function TitleCell({ title, subtitle, mono = false, leading }: Props) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      {leading}
      <StackedCell primary={title} secondary={subtitle} strong mono={mono} />
    </div>
  )
}
