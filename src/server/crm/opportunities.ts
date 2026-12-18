import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { isEsn } from "@/lib/crm/companies"
import { exceedsDaysPerWeek, isClientIntermediary } from "@/lib/crm/opportunities"
import { MISSION_OPPORTUNITY_WHERE } from "@/lib/missions/missions"
import { opportunityIdSchema, type CompanyId, type OpportunityId, type PersonId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { OpportunityInput } from "@/lib/schemas/opportunity"
import { isPrismaError, isRowGone, rowExists, violatedConstraint } from "@/lib/server-utils"

import {
  resolveDetailsSection,
  type DetailsSection,
  type DetailsSectionError,
} from "./details-section"
import { findOptedOutAt } from "./person-guards"
import { hasMissionData } from "@/server/missions/mission-data"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

export type OpportunityWriteData = OpportunityInput

export type OpportunityPatch = Partial<OpportunityWriteData> & { detailsSection?: DetailsSection }

type OpportunityFieldsPatch = Partial<OpportunityWriteData> & { detailsSection?: undefined }

export type OpportunityCreateError =
  | { code: "client_is_intermediary" }
  | { code: "days_out_of_range" }
  | { code: "intermediary_not_esn" }
  | { code: "referrer_not_found"; field: "referrerId" }
  | { code: "company_not_found"; field: "intermediaryId" | "clientId" }

export type OpportunityFieldsError =
  | OpportunityCreateError
  | { code: "not_found" }
  | { code: "intermediary_has_esn_interviews" }
  | { code: "has_mission_data" }
  | { code: "has_journal" }

export type OpportunityWriteError = OpportunityFieldsError | DetailsSectionError

export interface WrittenOpportunity {
  id: OpportunityId
  title: string
}

const WRITTEN_SELECT = { id: true, title: true } as const

const REFERRER_NOT_FOUND = { code: "referrer_not_found", field: "referrerId" } as const

const toWritten = (row: { id: string; title: string }): WrittenOpportunity => ({
  id: opportunityIdSchema.parse(row.id),
  title: row.title,
})

// Une ESN disparue passe ici et se lit ensuite sur la clé étrangère violée.
async function isNotEsn(
  client: Prisma.TransactionClient,
  companyId: CompanyId | null,
): Promise<boolean> {
  if (companyId === null) return false
  const company = await client.company.findUnique({
    where: { id: companyId },
    select: { types: true },
  })
  return company !== null && !isEsn(company)
}

// Un entretien côté ESN n'a plus de sens sans ESN : le retrait passe d'abord par l'entretien.
async function hasEsnInterviews(
  tx: Prisma.TransactionClient,
  opportunityId: OpportunityId,
): Promise<boolean> {
  const interview = await tx.interview.findFirst({
    where: { opportunityId, side: "ESN" },
    select: { id: true },
  })
  return interview !== null
}

// Un apporteur opposé reste un fait de l'opportunité : seul un nouveau choix est refusé.
async function isOptedOutReferrer(
  tx: Prisma.TransactionClient,
  referrerId: PersonId | null | undefined,
): Promise<boolean> {
  return referrerId != null && (await findOptedOutAt(tx, referrerId)) !== null
}

// Clé étrangère en `<Table>_<col>_fkey` : le nom dit quelle fiche a disparu.
function missingRelation(err: unknown): OpportunityCreateError | null {
  if (!isPrismaError(err, "P2003")) return null

  const constraint = violatedConstraint(err)
  if (constraint?.includes("referrerId")) return REFERRER_NOT_FOUND

  const field = (["intermediaryId", "clientId"] as const).find((candidate) =>
    constraint?.includes(candidate),
  )
  return field ? { code: "company_not_found", field } : null
}

export async function createOpportunity(
  data: OpportunityWriteData,
): Promise<DomainResult<WrittenOpportunity, OpportunityCreateError>> {
  if (isClientIntermediary(data.clientId, data.intermediaryId)) {
    return fail({ code: "client_is_intermediary" })
  }
  if (exceedsDaysPerWeek(data.onSiteDays, data.daysPerWeek)) {
    return fail({ code: "days_out_of_range" })
  }

  try {
    return await prisma.$transaction(
      async (tx): Promise<DomainResult<WrittenOpportunity, OpportunityCreateError>> => {
        if (await isNotEsn(tx, data.intermediaryId)) return fail({ code: "intermediary_not_esn" })
        if (await isOptedOutReferrer(tx, data.referrerId)) return fail(REFERRER_NOT_FOUND)
        return ok(toWritten(await tx.opportunity.create({ data, select: WRITTEN_SELECT })))
      },
    )
  } catch (err) {
    const missing = missingRelation(err)
    if (missing) return fail(missing)
    throw err
  }
}

export function updateOpportunity(
  id: OpportunityId,
  patch: OpportunityFieldsPatch,
): Promise<DomainResult<WrittenOpportunity, OpportunityFieldsError>>
export function updateOpportunity(
  id: OpportunityId,
  patch: OpportunityPatch,
): Promise<DomainResult<WrittenOpportunity, OpportunityWriteError>>
export function updateOpportunity(
  id: OpportunityId,
  patch: OpportunityFieldsPatch,
  expectedVersion: string,
): Promise<DomainResult<WrittenOpportunity, OpportunityFieldsError | StaleError>>
export async function updateOpportunity(
  id: OpportunityId,
  patch: OpportunityPatch,
  expectedVersion?: string,
): Promise<DomainResult<WrittenOpportunity, OpportunityWriteError | StaleError>> {
  const { detailsSection, ...fields } = patch

  try {
    return await prisma.$transaction(
      async (tx): Promise<DomainResult<WrittenOpportunity, OpportunityWriteError | StaleError>> => {
        // Un entretien ESN en cours de création (sa clé étrangère attend ce verrou) est vu par la lecture qui suit.
        await lockRow(tx, "Opportunity", id)
        const stored = await tx.opportunity.findUnique({
          where: { id },
          select: {
            updatedAt: true,
            referrerId: true,
            intermediaryId: true,
            clientId: true,
            daysPerWeek: true,
            onSiteDays: true,
            details: true,
            journal: { select: { opportunityId: true } },
          },
        })
        const version = checkRowVersion(stored, expectedVersion)
        if (!version.ok) return version
        if (!stored) return fail({ code: "not_found" })

        // Lu sous le verrou de l'opportunité : une phase ou un CRA en cours de création attend ce verrou et se voit ici.
        // Quitter le statut accepté ou le contrat freelance sortirait ses phases, CRA et chantiers du suivi.
        const leavesMission =
          (fields.status !== undefined && fields.status !== MISSION_OPPORTUNITY_WHERE.status) ||
          (fields.contract !== undefined && fields.contract !== MISSION_OPPORTUNITY_WHERE.contract)
        if (leavesMission && (await hasMissionData(tx, id))) {
          return fail({ code: "has_mission_data" })
        }
        // Le journal d'expérience n'existe que pour une opportunité acceptée : seul son propriétaire le supprime, donc le statut ne bouge plus tant qu'il existe.
        if (
          fields.status !== undefined &&
          fields.status !== MISSION_OPPORTUNITY_WHERE.status &&
          stored.journal !== null
        ) {
          return fail({ code: "has_journal" })
        }

        // Le CHECK `Opportunity_intermediary_client_check` porte sur la ligne fusionnée : un patch d'un seul côté se compare à l'autre en base.
        const clientId = fields.clientId === undefined ? stored.clientId : fields.clientId
        const intermediaryId =
          fields.intermediaryId === undefined ? stored.intermediaryId : fields.intermediaryId
        if (isClientIntermediary(clientId, intermediaryId)) {
          return fail({ code: "client_is_intermediary" })
        }

        // Une ESN déjà reliée qui a perdu son type reste acceptée, sinon plus aucune modification ne passerait : seul un nouveau choix est revérifié.
        const intermediaryChanged =
          fields.intermediaryId !== undefined && fields.intermediaryId !== stored.intermediaryId
        if (intermediaryChanged && (await isNotEsn(tx, fields.intermediaryId ?? null))) {
          return fail({ code: "intermediary_not_esn" })
        }
        // Seul un retrait est refusé : une fiche déjà sans ESN malgré ses entretiens reste modifiable.
        if (intermediaryChanged && intermediaryId === null && (await hasEsnInterviews(tx, id))) {
          return fail({ code: "intermediary_has_esn_interviews" })
        }

        if (
          fields.referrerId !== stored.referrerId &&
          (await isOptedOutReferrer(tx, fields.referrerId))
        ) {
          return fail(REFERRER_NOT_FOUND)
        }

        // Un patch qui ne change qu'un des deux jours se compare à la valeur en base.
        if (fields.daysPerWeek !== undefined || fields.onSiteDays !== undefined) {
          const daysPerWeek =
            fields.daysPerWeek === undefined ? stored.daysPerWeek : fields.daysPerWeek
          const onSiteDays = fields.onSiteDays === undefined ? stored.onSiteDays : fields.onSiteDays
          if (exceedsDaysPerWeek(onSiteDays, daysPerWeek)) {
            return fail({ code: "days_out_of_range" })
          }
        }

        const section = detailsSection
          ? resolveDetailsSection(stored.details, detailsSection)
          : null
        if (section && !section.ok) return section

        const updated = await tx.opportunity.update({
          where: { id },
          data: section ? { ...fields, details: section.value } : fields,
          select: WRITTEN_SELECT,
        })
        return ok(toWritten(updated))
      },
    )
  } catch (err) {
    const missing = missingRelation(err)
    if (missing) return fail(missing)
    if (await isRowGone(err, () => rowExists(prisma.opportunity, { id }))) {
      return fail({ code: "not_found" })
    }
    throw err
  }
}

export interface OpportunityDeleted {
  readonly id: OpportunityId
  readonly title: string
  readonly interviewIds: readonly string[]
}

export type OpportunityDeleteError =
  NotFound | { code: "has_mission_data" } | { code: "has_journal" }

// Les entretiens de l'opportunité partent avec elle (cascade) : leurs identifiants sont lus sous le verrou, que la création d'un entretien (sa clé étrangère) attend aussi, donc la liste rendue est celle qui disparaît.
// Les phases et les CRA retiennent la mission : même lecture sous verrou que `updateOpportunity`, les clés étrangères `Restrict` restent le filet. Le journal d'engagement est refusé de même, après les données de mission : seul son propriétaire le supprime.
export function deleteOpportunity(
  id: OpportunityId,
): Promise<DomainResult<OpportunityDeleted, OpportunityDeleteError>> {
  return prisma.$transaction(
    async (tx): Promise<DomainResult<OpportunityDeleted, OpportunityDeleteError>> => {
      await lockRow(tx, "Opportunity", id)
      const found = await tx.opportunity.findUnique({
        where: { id },
        select: {
          title: true,
          interviews: { select: { id: true }, orderBy: { id: "asc" } },
          journal: { select: { opportunityId: true } },
        },
      })
      if (found === null) return fail({ code: "not_found" })
      if (await hasMissionData(tx, id)) return fail({ code: "has_mission_data" })
      if (found.journal !== null) return fail({ code: "has_journal" })

      await tx.opportunity.delete({ where: { id } })
      return ok({
        id,
        title: found.title,
        interviewIds: found.interviews.map((interview) => interview.id),
      })
    },
  )
}
