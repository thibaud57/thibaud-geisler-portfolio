import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { ENGAGEMENT_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"
import { engagementHasEndMonth } from "@/lib/crm/engagements"
import {
  engagementNoteIdSchema,
  opportunityIdSchema,
  type EngagementNoteId,
  type OpportunityId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { journalVersion, type StaleError } from "@/lib/record-version"
import type { EngagementJournalInput } from "@/lib/schemas/engagement-journal"
import type { NoteInput } from "@/lib/schemas/workstream-items"
import { checkRecordVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import {
  resolveDetailsSection,
  type DetailsSection,
  type DetailsSectionError,
} from "./details-section"

interface NotEngagement {
  code: "not_engagement"
}

type EndMonthError = { code: "end_on_freelance" } | { code: "end_before_start" }

export type EngagementJournalError = NotFound | NotEngagement | EndMonthError | StaleError

const ENGAGEMENT_SELECT = {
  status: true,
  contract: true,
  startMonth: true,
  journal: { select: { updatedAt: true, exitRole: true, endMonth: true, details: true } },
} as const satisfies Prisma.OpportunitySelect

type Engagement = Prisma.OpportunityGetPayload<{ select: typeof ENGAGEMENT_SELECT }>

// Verrou de l'opportunité en premier : une écriture concurrente du journal ou de ses notes, ou la suppression de l'opportunité, passe avant ou après, jamais entre la lecture et l'écriture.
function inEngagement<R extends DomainResult<unknown, { code: string }>>(
  id: OpportunityId,
  write: (tx: Prisma.TransactionClient, engagement: Engagement) => Promise<R>,
): Promise<R | DomainResult<never, NotFound | NotEngagement>> {
  return prisma.$transaction(
    async (tx): Promise<R | DomainResult<never, NotFound | NotEngagement>> => {
      await lockRow(tx, "Opportunity", id)
      const engagement = await tx.opportunity.findUnique({
        where: { id },
        select: ENGAGEMENT_SELECT,
      })
      if (engagement === null) return fail<NotFound>({ code: "not_found" })
      if (engagement.status !== "ACCEPTEE") return fail<NotEngagement>({ code: "not_engagement" })
      return write(tx, engagement)
    },
  )
}

// La fin d'un freelance vient de ses phases ; un mois de fin court jusqu'à son dernier jour, il peut donc tomber le mois du démarrage.
function endMonthError(
  engagement: Engagement,
  endMonth: Date | null | undefined,
): EndMonthError | null {
  if (endMonth === null || endMonth === undefined) return null
  if (!engagementHasEndMonth(engagement.contract)) return { code: "end_on_freelance" }
  if (engagement.startMonth !== null && endMonth < engagement.startMonth) {
    return { code: "end_before_start" }
  }
  return null
}

function checkJournalVersion(
  engagement: Engagement,
  expectedVersion: string | undefined,
): DomainResult<true, NotFound | StaleError> {
  return expectedVersion === undefined
    ? ok(true)
    : checkRecordVersion(journalVersion(engagement.journal), expectedVersion)
}

const journalData = (id: OpportunityId, input: Partial<EngagementJournalInput>) => ({
  ...input,
  opportunityId: id,
  details: input.details ?? ENGAGEMENT_DETAILS_TEMPLATE,
})

// Chemin du formulaire : écrit tous les champs, crée le journal au gabarit s'il manque. `expectedVersion` absent : aucun contrôle.
export function saveEngagementJournal(
  id: OpportunityId,
  input: EngagementJournalInput,
  expectedVersion: string | undefined,
): Promise<DomainResult<{ id: OpportunityId }, EngagementJournalError>> {
  return inEngagement(
    id,
    async (
      tx,
      engagement,
    ): Promise<DomainResult<{ id: OpportunityId }, EngagementJournalError>> => {
      // Version d'abord : un formulaire périmé reçoit le refus « stale », pas une erreur sur un champ qu'il n'a pas changé.
      const version = checkJournalVersion(engagement, expectedVersion)
      if (!version.ok) return version
      const refused = endMonthError(engagement, input.endMonth)
      if (refused) return fail(refused)

      await tx.engagementJournal.upsert({
        where: { opportunityId: id },
        create: journalData(id, input),
        update: input,
      })
      return ok({ id })
    },
  )
}

export function createEngagementJournal(
  id: OpportunityId,
  input: Partial<EngagementJournalInput>,
): Promise<
  DomainResult<{ id: OpportunityId }, EngagementJournalError | { code: "journal_exists" }>
> {
  return inEngagement(
    id,
    async (
      tx,
      engagement,
    ): Promise<DomainResult<{ id: OpportunityId }, EndMonthError | { code: "journal_exists" }>> => {
      const refused = endMonthError(engagement, input.endMonth)
      if (refused) return fail(refused)
      if (engagement.journal !== null) return fail({ code: "journal_exists" })

      await tx.engagementJournal.create({ data: journalData(id, input) })
      return ok({ id })
    },
  )
}

// Un champ absent reste inchangé. `section` remplace une section des Détails et l'emporte sur `patch.details` ; un bilan vidé par le formulaire (nul) repart du gabarit.
export function updateEngagementJournal(
  id: OpportunityId,
  patch: Partial<EngagementJournalInput>,
  section?: DetailsSection,
): Promise<DomainResult<{ id: OpportunityId }, EngagementJournalError | DetailsSectionError>> {
  return inEngagement(
    id,
    async (
      tx,
      engagement,
    ): Promise<
      DomainResult<{ id: OpportunityId }, NotFound | EndMonthError | DetailsSectionError>
    > => {
      if (engagement.journal === null) return fail({ code: "not_found" })
      const refused = endMonthError(engagement, patch.endMonth)
      if (refused) return fail(refused)
      const resolved = section
        ? resolveDetailsSection(engagement.journal.details ?? ENGAGEMENT_DETAILS_TEMPLATE, section)
        : null
      if (resolved && !resolved.ok) return resolved

      await tx.engagementJournal.update({
        where: { opportunityId: id },
        data: resolved ? { ...patch, details: resolved.value } : patch,
      })
      return ok({ id })
    },
  )
}

// Les notes partent avec le journal (cascade) : leurs identifiants sont lus sous le verrou de l'opportunité, que l'ajout d'une note prend aussi, donc la liste rendue est celle qui disparaît.
export function deleteEngagementJournal(
  id: OpportunityId,
): Promise<DomainResult<{ noteIds: EngagementNoteId[] }, NotFound>> {
  return prisma.$transaction(
    async (tx): Promise<DomainResult<{ noteIds: EngagementNoteId[] }, NotFound>> => {
      await lockRow(tx, "Opportunity", id)
      const journal = await tx.engagementJournal.findUnique({
        where: { opportunityId: id },
        select: { notes: { select: { id: true }, orderBy: { id: "asc" } } },
      })
      if (journal === null) return fail({ code: "not_found" })

      await tx.engagementJournal.delete({ where: { opportunityId: id } })
      return ok({ noteIds: journal.notes.map((note) => engagementNoteIdSchema.parse(note.id)) })
    },
  )
}

// Une date future reste permise : la note peut marquer un jalon. Le journal naît au gabarit avec sa première note.
export function addEngagementNote(
  id: OpportunityId,
  input: NoteInput,
  today: Date,
): Promise<DomainResult<{ id: EngagementNoteId }, NotFound | NotEngagement>> {
  return inEngagement(
    id,
    async (tx, engagement): Promise<DomainResult<{ id: EngagementNoteId }, never>> => {
      if (engagement.journal === null) {
        await tx.engagementJournal.create({ data: journalData(id, {}) })
      }
      const note = await tx.engagementNote.create({
        data: { opportunityId: id, text: input.text, date: input.date ?? today },
        select: { id: true },
      })
      return ok({ id: engagementNoteIdSchema.parse(note.id) })
    },
  )
}

export type NoteWriteError = NotFound | NotEngagement

// La note se retrouve par son opportunité (jamais changée) : le verrou se prend sur elle, comme pour les autres écritures, puis la note est écrite sous ce verrou. `count` à 0 : la note a disparu entre-temps.
async function writeNote(
  id: EngagementNoteId,
  write: (tx: Prisma.TransactionClient) => Promise<{ count: number }>,
): Promise<DomainResult<{ id: EngagementNoteId }, NoteWriteError>> {
  const note = await prisma.engagementNote.findUnique({
    where: { id },
    select: { opportunityId: true },
  })
  if (note === null) return fail<NotFound>({ code: "not_found" })

  return inEngagement(
    opportunityIdSchema.parse(note.opportunityId),
    async (tx): Promise<DomainResult<{ id: EngagementNoteId }, NotFound>> =>
      (await write(tx)).count === 0 ? fail({ code: "not_found" }) : ok({ id }),
  )
}

// Champ absent inchangé (`undefined` pour Prisma).
export function updateEngagementNote(
  id: EngagementNoteId,
  patch: Partial<NoteInput>,
): Promise<DomainResult<{ id: EngagementNoteId }, NoteWriteError>> {
  return writeNote(id, (tx) => tx.engagementNote.updateMany({ where: { id }, data: patch }))
}

export function deleteEngagementNote(
  id: EngagementNoteId,
): Promise<DomainResult<{ id: EngagementNoteId }, NoteWriteError>> {
  return writeNote(id, (tx) => tx.engagementNote.deleteMany({ where: { id } }))
}
