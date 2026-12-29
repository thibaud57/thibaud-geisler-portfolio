import { ACTIONS_COLUMN_WIDTH } from "@/lib/admin/table-widths"

export const FORECAST_COLUMN_WIDTHS = {
  month: 104,
  state: 112,
  clients: 128,
  invoices: 136,
  days: 72,
  produced: 88,
  collected: 96,
  deductions: 112,
  net: 80,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

export type ForecastColumnKey = keyof typeof FORECAST_COLUMN_WIDTHS
