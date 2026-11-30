import {
  Building2,
  CalendarCheck,
  Gauge,
  Landmark,
  ListTodo,
  UserPlus,
  UserSearch,
} from "lucide-react"

import type { CrmJob } from "@/generated/prisma/client"
import type { IconComponent } from "@/lib/icons"

export const JOB_ICONS: Record<CrmJob, IconComponent> = {
  ADD_LEAD: UserPlus,
  SOURCE_LEADS: UserSearch,
  ENRICH_COMPANY: Building2,
  QUALIFY_LEAD: Gauge,
  PREFILL_LEGAL_ENTITY: Landmark,
  DAILY_REVIEW: ListTodo,
  WEEKLY_REVIEW: CalendarCheck,
}
