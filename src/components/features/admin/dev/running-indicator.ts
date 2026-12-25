import { LoaderCircle } from "lucide-react"

import { countedCard } from "@/components/features/admin/dev/counted-card"

// La carte « En cours » des indicateurs de dev : les audits et les sessions de specs.
export const RUNNING = countedCard("En cours", LoaderCircle, "info")

export const runningLinesOf = (running: number) => ({
  primary: String(running),
  secondary: "file d'agent-os",
})
