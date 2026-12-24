import { Bug, GitPullRequest, ShieldCheck, Wrench, type LucideIcon } from "lucide-react"

import type { DevRunType } from "@/generated/prisma/client"

export const DEV_RUN_ICONS: Readonly<Record<DevRunType | "AUDIT", LucideIcon>> = {
  IMPLEMENTATION: Wrench,
  FINALIZE: GitPullRequest,
  CORRECTION: Bug,
  AUDIT: ShieldCheck,
}
