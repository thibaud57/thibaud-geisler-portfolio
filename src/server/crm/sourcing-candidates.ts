import "server-only"
import { revalidatePath } from "next/cache"

import type {
  CandidateFamily,
  CandidateRelevance,
  CandidateStatus,
  Prisma,
  Zone,
} from "@/generated/prisma/client"
import { ADMIN_LEADS_PATH } from "@/lib/admin/routes"
import {
  candidateFreshness,
  candidateRetentionCutoff,
  type CompanySignalType,
} from "@/lib/crm/sourcing-candidates"
import { sourcingCandidateIdSchema, type SourcingCandidateId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { isPrismaError } from "@/lib/server-utils"

import { fail, ok, type DomainResult } from "@/server/result"

export interface SourcingCandidateData {
  readonly companyName: string
  readonly title: string
  readonly family: CandidateFamily
  readonly signalType: CompanySignalType
  readonly occurredOn: Date
  readonly relevance: CandidateRelevance
  readonly zone: Zone | null
  readonly contactName: string | null
  readonly contactJobTitle: string | null
  readonly matchReason: string
  readonly sourceUrl: string
}

export type TriagedStatus = Exclude<CandidateStatus, "A_TRIER">

export type CandidateCreateError =
  | { code: "already_seen"; id: SourcingCandidateId; status: CandidateStatus }
  | { code: "stale_signal" }

export type CandidateTriageError =
  { code: "not_found" } | { code: "already_triaged"; status: TriagedStatus }

type CandidateCreateResult = DomainResult<{ id: SourcingCandidateId }, CandidateCreateError>

type CandidateTriageResult = DomainResult<{ id: SourcingCandidateId }, CandidateTriageError>

const seenSelect = { id: true, status: true } as const

const toId = (row: { id: string }): { id: SourcingCandidateId } => ({
  id: sourcingCandidateIdSchema.parse(row.id),
})

// Le domaine n'invalide aucun cache : l'adaptateur appelle cette fonction après l'écriture.
export function revalidateCandidateLists(): void {
  revalidatePath(ADMIN_LEADS_PATH, "layout")
}

// La purge des échus se fait à chaque écriture, dans sa transaction : aucune tâche planifiée.
const purgeExpired = (tx: Prisma.TransactionClient, now: Date) =>
  tx.sourcingCandidate.deleteMany({ where: { createdAt: { lt: candidateRetentionCutoff(now) } } })

const alreadySeen = (seen: { id: string; status: CandidateStatus }): CandidateCreateResult =>
  fail({ code: "already_seen", ...toId(seen), status: seen.status })

export async function createSourcingCandidate(
  data: SourcingCandidateData,
  now: Date,
): Promise<CandidateCreateResult> {
  if (candidateFreshness(data, now) === "PERIME") return fail({ code: "stale_signal" })

  try {
    return await prisma.$transaction(async (tx): Promise<CandidateCreateResult> => {
      // Purge avant l'unicité : la source d'un candidat échu doit pouvoir être reprise.
      await purgeExpired(tx, now)
      const seen = await tx.sourcingCandidate.findUnique({
        where: { sourceUrl: data.sourceUrl },
        select: seenSelect,
      })
      if (seen) return alreadySeen(seen)
      return ok(toId(await tx.sourcingCandidate.create({ data, select: { id: true } })))
    })
  } catch (err) {
    if (!isPrismaError(err, "P2002")) throw err
    // Création concurrente de la même source : le gagnant a commité, on relit son candidat.
    const seen = await prisma.sourcingCandidate.findUniqueOrThrow({
      where: { sourceUrl: data.sourceUrl },
      select: seenSelect,
    })
    return alreadySeen(seen)
  }
}

export async function triageSourcingCandidate(
  id: SourcingCandidateId,
  status: TriagedStatus,
  now: Date,
): Promise<CandidateTriageResult> {
  return prisma.$transaction(async (tx): Promise<CandidateTriageResult> => {
    await purgeExpired(tx, now)
    const candidate = await tx.sourcingCandidate.findUnique({
      where: { id },
      select: { status: true },
    })
    if (!candidate) return fail({ code: "not_found" })
    // Un candidat gardé peut encore être écarté ; tout autre candidat déjà trié est définitif.
    if (candidate.status !== "A_TRIER" && !(candidate.status === "GARDE" && status === "ECARTE")) {
      return fail({ code: "already_triaged", status: candidate.status })
    }
    await tx.sourcingCandidate.update({
      where: { id },
      data: { status, contactName: null, contactJobTitle: null },
    })
    return ok({ id })
  })
}
