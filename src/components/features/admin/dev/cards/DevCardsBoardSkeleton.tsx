import { BoardSkeleton } from "@/components/features/admin/board/BoardSkeleton"
import { Skeleton } from "@/components/ui/skeleton"
import { DEV_CARD_STATUSES } from "@/lib/dev/dev-cards"

export function DevCardsBoardSkeleton() {
  return (
    <BoardSkeleton
      columns={DEV_CARD_STATUSES.length}
      toolbar={<Skeleton className="h-8 w-full max-w-80" />}
    />
  )
}
