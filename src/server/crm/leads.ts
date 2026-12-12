import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { pointsOf, qualificationScore, resolveQualification } from "@/lib/crm/lead-qualification"
import type { StaleError } from "@/lib/record-version"
import type { PersonId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { LeadInput } from "@/lib/schemas/lead"
import { isPrismaError, rowExists, violatedConstraint } from "@/lib/server-utils"

import type { DetailsSection } from "./details-section"
import { personRoleDeleted, readPersonCascade, type PersonRoleDeleted } from "./person-delete"
import {
  assertNewIdentity,
  assertOptOutOver,
  deletePersonIfRoleless,
  PersonRetentionLockedError,
  readRoleVersion,
  type IdentityField,
} from "./person-guards"
import {
  guardFailure,
  updatePersonFields,
  writePersonRecord,
  type PersonFieldsError,
  type PersonWriteError,
} from "./person-write"
import { checkRecordVersion } from "@/server/record-version"
import { fail, ok, type DomainResult } from "@/server/result"

export type LeadWriteData = LeadInput

export type LeadPatch = Partial<LeadWriteData> & { detailsSection?: DetailsSection }

type LeadFieldsPatch = Partial<LeadWriteData> & { detailsSection?: undefined }

type LeadWriteResult<E extends { code: string }> = Promise<DomainResult<{ personId: string }, E>>

export interface LeadJobFacts {
  optedOut: boolean
}

export async function findLeadJobFacts(
  personId: PersonId,
  db: Prisma.TransactionClient = prisma,
): Promise<LeadJobFacts | null> {
  const lead = await db.lead.findUnique({
    where: { personId },
    select: { person: { select: { optedOutAt: true } } },
  })
  return lead === null ? null : { optedOut: lead.person.optedOutAt !== null }
}

function writeFailure(err: unknown): PersonFieldsError | null {
  const guard = guardFailure(err)
  if (guard) return guard
  if (isPrismaError(err, "P2002")) {
    const field: IdentityField = violatedConstraint(err)?.includes("email")
      ? "email"
      : "linkedinUrl"
    return { code: "identity_taken", field }
  }
  if (isPrismaError(err, "P2003")) return { code: "company_not_found" }
  return null
}

export function createLead(data: LeadWriteData): LeadWriteResult<PersonFieldsError> {
  const {
    origin,
    status,
    interest,
    channel,
    budgetPoints,
    needPoints,
    authorityPoints,
    fitPoints,
    ...person
  } = data
  const points = pointsOf(data)

  return writePersonRecord(async (tx) => {
    await assertNewIdentity(tx, data, null)
    const created = await tx.person.create({ data: person })
    await tx.lead.create({
      data: {
        origin,
        status,
        interest,
        channel,
        ...points,
        score: qualificationScore(points),
        personId: created.id,
      },
    })
    return ok({ personId: created.id })
  }, writeFailure)
}

export function updateLead(
  personId: PersonId,
  patch: LeadFieldsPatch,
): LeadWriteResult<PersonFieldsError>
export function updateLead(personId: PersonId, patch: LeadPatch): LeadWriteResult<PersonWriteError>
export function updateLead(
  personId: PersonId,
  patch: LeadFieldsPatch,
  expectedVersion: string,
): LeadWriteResult<PersonFieldsError | StaleError>
export function updateLead(
  personId: PersonId,
  patch: LeadPatch,
  expectedVersion?: string,
): LeadWriteResult<PersonWriteError | StaleError> {
  const {
    origin,
    status,
    interest,
    channel,
    detailsSection,
    budgetPoints,
    needPoints,
    authorityPoints,
    fitPoints,
    ...person
  } = patch

  return writePersonRecord<PersonWriteError | StaleError>(
    async (tx) => {
      if (expectedVersion !== undefined) {
        const version = checkRecordVersion(
          await readRoleVersion(tx, personId, "lead"),
          expectedVersion,
        )
        if (!version.ok) return version
      }
      return updatePersonFields(tx, personId, person, detailsSection, async () => {
        const current = await tx.lead.findUniqueOrThrow({
          where: { personId },
          select: {
            origin: true,
            score: true,
            budgetPoints: true,
            needPoints: true,
            authorityPoints: true,
            fitPoints: true,
          },
        })
        const { points, score } = resolveQualification(
          { origin: current.origin, points: pointsOf(current), score: current.score },
          { origin, points: { budgetPoints, needPoints, authorityPoints, fitPoints } },
        )
        await tx.lead.update({
          where: { personId },
          data: { origin, status, interest, channel, ...points, score },
        })
      })
    },
    writeFailure,
    () => rowExists(prisma.lead, { personId }),
  )
}

export type LeadDeleteError = { code: "not_found" } | { code: "opted_out_locked"; until: Date }

// Le lead part avec les signaux de la personne ; la personne part avec lui quand elle n'a pas d'autre rôle. Le lead lu sous le verrou de la personne : un concurrent qui l'a supprimé avant rend `not_found`.
export async function deleteLead(
  personId: PersonId,
): Promise<DomainResult<PersonRoleDeleted, LeadDeleteError>> {
  try {
    return await prisma.$transaction(async (tx) => {
      await assertOptOutOver(tx, personId)
      if (
        (await tx.lead.findUnique({ where: { personId }, select: { personId: true } })) === null
      ) {
        return fail({ code: "not_found" as const })
      }
      const cascade = await readPersonCascade(tx, personId)

      await tx.lead.delete({ where: { personId } })
      await tx.signal.deleteMany({ where: { personId } })
      const { count } = await deletePersonIfRoleless(tx, personId)
      return ok(personRoleDeleted(personId, count > 0, cascade, cascade.signalIds))
    })
  } catch (err) {
    if (err instanceof PersonRetentionLockedError) {
      return fail({ code: "opted_out_locked", until: err.until })
    }
    throw err
  }
}
