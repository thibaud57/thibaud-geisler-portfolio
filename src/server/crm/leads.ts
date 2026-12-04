import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { pointsOf, qualificationScore, resolveQualification } from "@/lib/crm/lead-qualification"
import { leadVersion, type StaleError } from "@/lib/crm/record-version"
import type { PersonId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { LeadInput } from "@/lib/schemas/lead"
import { isPrismaError, rowExists, violatedConstraint } from "@/lib/server-utils"

import type { DetailsSection } from "./details-section"
import { assertNewIdentity, lockPerson, type IdentityField } from "./person-guards"
import {
  guardFailure,
  updatePersonFields,
  writePersonRecord,
  type PersonFieldsError,
  type PersonWriteError,
} from "./person-write"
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

// Version lue à l'ouverture du formulaire : relue dans la transaction, une différence refuse l'écriture (un agent a écrit entre-temps).
async function checkVersion(
  tx: Prisma.TransactionClient,
  personId: PersonId,
  expected: string,
): Promise<DomainResult<true, { code: "not_found" } | StaleError>> {
  // Le verrou que prend toute écriture de la personne : la version relue ne change plus avant l'écriture qui suit.
  await lockPerson(tx, personId)
  const current = await tx.lead.findUnique({
    where: { personId },
    select: { updatedAt: true, person: { select: { updatedAt: true } } },
  })
  if (!current) return fail({ code: "not_found" })
  const version = leadVersion({
    personUpdatedAt: current.person.updatedAt,
    leadUpdatedAt: current.updatedAt,
  })
  return version === expected ? ok(true) : fail({ code: "stale" })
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
        const version = await checkVersion(tx, personId, expectedVersion)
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
