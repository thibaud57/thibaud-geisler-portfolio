import {
  Building2,
  CalendarCheck,
  FilePenLine,
  Gauge,
  Landmark,
  ListTodo,
  Moon,
  Sun,
  UserPlus,
  UserSearch,
  type LucideIcon,
} from "lucide-react"

import type { CrmJob } from "@/generated/prisma/client"

export const JOB_ICONS: Readonly<Record<CrmJob, LucideIcon>> = {
  ADD_LEAD: UserPlus,
  SOURCE_LEADS: UserSearch,
  ENRICH_COMPANY: Building2,
  QUALIFY_LEAD: Gauge,
  PREFILL_LEGAL_ENTITY: Landmark,
  DAILY_REVIEW: ListTodo,
  WEEKLY_REVIEW: CalendarCheck,
  MISSION_DAILY_REVIEW: Sun,
  MISSION_DAILY_WRAP: Moon,
  MISSION_CRA: FilePenLine,
}
