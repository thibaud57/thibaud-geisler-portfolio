import type { ReactNode } from "react"

import { Skeleton } from "@/components/ui/skeleton"

export function BoardSkeleton({ columns, toolbar }: { columns: number; toolbar: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4" aria-hidden>
      {toolbar}
      <div className="grid min-h-0 flex-1 auto-cols-[minmax(13.75rem,1fr)] grid-flow-col gap-4 overflow-hidden">
        {Array.from({ length: columns }, (_, column) => (
          <Skeleton key={column} className="h-full rounded-xl" />
        ))}
      </div>
    </div>
  )
}
