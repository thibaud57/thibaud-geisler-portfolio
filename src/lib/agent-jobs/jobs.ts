import type { RunOut, RunStatus } from "@/generated/agent-os"
import type { CrmJob, JobRunFinalStatus } from "@/generated/prisma/client"
import { DAY_MS } from "@/lib/date-time"
import { type PersonId, personIdSchema } from "@/lib/ids"

export interface LastRun {
  runId: string
  status: RunStatus
  job: CrmJob
}

const FINAL_STATUS_OF: Readonly<Record<RunStatus, JobRunFinalStatus | null>> = {
  queued: null,
  running: null,
  waiting: null,
  done: "DONE",
  failed: "FAILED",
  interrupted: "INTERRUPTED",
}

/** L'état final à garder en base pour ce statut, `null` tant que le run est actif. */
export const finalStatusOf = (status: RunStatus): JobRunFinalStatus | null =>
  FINAL_STATUS_OF[status]

export const RUN_STATUS_OF_FINAL: Readonly<Record<JobRunFinalStatus, RunStatus>> = {
  DONE: "done",
  FAILED: "failed",
  INTERRUPTED: "interrupted",
}

// Au-delà, agent-os a purgé le run : l'app le tient pour purgé sans le relire.
const RUN_RETENTION_DAYS = 30

export const runRetentionCutoff = (now: Date): Date =>
  new Date(now.getTime() - RUN_RETENTION_DAYS * DAY_MS)

export const JOB_LABELS: Readonly<Record<CrmJob, string>> = {
  ADD_LEAD: "Ajout de lead",
  SOURCE_LEADS: "Sourcing",
  ENRICH_COMPANY: "Enrichissement",
  QUALIFY_LEAD: "Qualification",
  PREFILL_LEGAL_ENTITY: "Entité légale",
  DAILY_REVIEW: "Revue du jour",
  WEEKLY_REVIEW: "Revue de la semaine",
  MISSION_DAILY_REVIEW: "Revue du matin",
  MISSION_DAILY_WRAP: "Clôture du soir",
  MISSION_CRA: "CRA de la semaine",
}

export const jobGlyphRunOf = (run: Pick<LastRun, "job" | "status"> | null) =>
  run === null ? null : { label: JOB_LABELS[run.job], status: run.status }

export const JOB_STOP_TEXTS = {
  description:
    "Le job s'interrompt tout de suite. Les écritures déjà acceptées restent, son bouton en lance un nouveau.",
  requestedToast: "Le job s'arrête à la fin de l'étape en cours.",
} as const

export const JOB_LAUNCHED_TOASTS: Readonly<Record<CrmJob, string>> = {
  ADD_LEAD: "Ajout de lead lancé",
  SOURCE_LEADS: "Sourcing lancé",
  ENRICH_COMPANY: "Enrichissement lancé",
  QUALIFY_LEAD: "Qualification lancée",
  PREFILL_LEGAL_ENTITY: "Pré-remplissage lancé",
  DAILY_REVIEW: "Revue du jour lancée",
  WEEKLY_REVIEW: "Revue de la semaine lancée",
  MISSION_DAILY_REVIEW: "Revue du matin lancée",
  MISSION_DAILY_WRAP: "Clôture du soir lancée",
  MISSION_CRA: "CRA de la semaine lancé",
}

/** Origine d'un fil ouvert depuis la vue Sourcing, y compris celui d'un ajout de lead lancé depuis un candidat. */
export const SOURCING_VIEW_ORIGIN = "Leads · Sourcing"

// Origine affichée dans le fil (« Lancé depuis … ») quand le run n'en porte pas d'autre.
export const JOB_DEFAULT_ORIGINS: Readonly<Record<CrmJob, string>> = {
  ADD_LEAD: "Leads",
  SOURCE_LEADS: SOURCING_VIEW_ORIGIN,
  ENRICH_COMPANY: "la fiche de l'entreprise",
  QUALIFY_LEAD: "la fiche du lead",
  PREFILL_LEGAL_ENTITY: "l'entité légale",
  DAILY_REVIEW: "Actions",
  WEEKLY_REVIEW: "Revue hebdo",
  MISSION_DAILY_REVIEW: "Suivi mission",
  MISSION_DAILY_WRAP: "Suivi mission",
  MISSION_CRA: "Suivi mission",
}

export const MISSION_DAILY_JOBS = [
  "MISSION_DAILY_REVIEW",
  "MISSION_DAILY_WRAP",
] as const satisfies readonly CrmJob[]

export type MissionDailyJob = (typeof MISSION_DAILY_JOBS)[number]

const MISSION_JOBS: ReadonlySet<CrmJob> = new Set<CrmJob>([...MISSION_DAILY_JOBS, "MISSION_CRA"])

export const isMissionJob = (job: CrmJob): boolean => MISSION_JOBS.has(job)

// Le job que lance le bouton de la fiche entreprise ; la liste et le fil lisent le job du run (`run.job`).
export const ENRICH_COMPANY_JOB = "ENRICH_COMPANY" as const satisfies CrmJob

export const joinParts = (...parts: readonly (string | null)[]): string =>
  parts.filter((part) => part !== null && part !== "").join(" · ")

/** Libellé suivi de sa cible (« Enrichissement · Acme »), le libellé seul quand la cible est absente ou vide. */
export const withTarget = (label: string, target: string | null): string => joinParts(label, target)

const LAUNCHED_DESCRIPTION =
  "Telegram vous prévient s'il attend une réponse et quand il se termine."

export const launchedToastDescription = (target: string | null): string =>
  joinParts(target, LAUNCHED_DESCRIPTION)

export const launchedFromText = (from: string, target: string | null): string =>
  `Lancé depuis ${withTarget(from, target)}`

/** Le lead qu'un ajout a créé : un lead seulement mis à jour n'est pas un ajout. */
export const createdLeadId = (entities: RunOut["entities"]): PersonId | null => {
  const created = entities.find((entity) => entity.entity === "lead" && entity.action === "created")

  if (created === undefined) return null

  // Un identifiant illisible n'est pas un lead rattachable : un run ne doit pas casser les vues qui lisent les autres.
  const parsed = personIdSchema.safeParse(created.id)
  return parsed.success ? parsed.data : null
}
