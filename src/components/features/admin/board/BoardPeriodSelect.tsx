import { PeriodSelect } from "@/components/features/admin/table/PeriodSelect"
import {
  BOARD_PERIOD_LABELS,
  BOARD_PERIOD_VALUES,
  type BoardPeriod,
} from "@/lib/admin/board-period"

interface Props {
  value: BoardPeriod
  onChange: (period: BoardPeriod) => void
}

export function BoardPeriodSelect({ value, onChange }: Props) {
  return (
    <PeriodSelect
      value={value}
      onChange={onChange}
      values={BOARD_PERIOD_VALUES}
      labels={BOARD_PERIOD_LABELS}
    />
  )
}
