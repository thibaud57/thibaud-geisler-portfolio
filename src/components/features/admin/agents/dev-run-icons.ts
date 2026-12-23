import { Bug, GitPullRequest, Wrench, type LucideIcon } from "lucide-react"

import type { DevRunType } from "@/generated/prisma/client"

export const DEV_RUN_ICONS: Readonly<Record<DevRunType, LucideIcon>> = {
  IMPLEMENTATION: Wrench,
  FINALIZE: GitPullRequest,
  CORRECTION: Bug,
}
