import { useState } from "react"

import type { BoardPeriod } from "@/lib/admin/board-period"

export function useBoardPeriod(initial: BoardPeriod) {
  // Instant figé au montage : le filtre Période reste stable pendant la consultation.
  const [now] = useState(() => new Date())
  const [period, setPeriod] = useState(initial)
  return { now, period, setPeriod }
}
