import type { CrmJob } from "@/generated/prisma/client"

export const JOB_LABELS: Record<CrmJob, string> = {
  ADD_LEAD: "Ajout de lead",
  SOURCE_LEADS: "Sourcing",
  ENRICH_COMPANY: "Enrichissement",
  QUALIFY_LEAD: "Qualification",
  PREFILL_LEGAL_ENTITY: "Entité légale",
  DAILY_REVIEW: "Revue du jour",
  WEEKLY_REVIEW: "Revue de la semaine",
}

// Le job des entreprises : lu par l'action de lancement, la liste (derniers runs) et le fil qu'ouvre son badge.
export const ENRICH_COMPANY_JOB = "ENRICH_COMPANY" as const satisfies CrmJob

/** Libellé suivi de sa cible (« Enrichissement · Acme »), le libellé seul quand la cible est vide. */
export const withTarget = (label: string, target: string): string =>
  target === "" ? label : `${label} · ${target}`
