import { LoaderCircle } from "lucide-react"

import { tintedIcon } from "@/lib/tinted-icon"

// La carte « En cours » des indicateurs de dev : les audits et les sessions de specs.
export const RUNNING_CARD = { label: "En cours", icon: tintedIcon(LoaderCircle, "muted") } as const

const RUNNING_ICON = tintedIcon(LoaderCircle, "info")

export const runningCardOf = (running: number) => ({
  ...RUNNING_CARD,
  icon: running > 0 ? RUNNING_ICON : RUNNING_CARD.icon,
})

export const runningLinesOf = (running: number) => ({
  primary: String(running),
  secondary: "file d'agent-os",
})
