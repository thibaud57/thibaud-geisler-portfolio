import "server-only"

import { Prisma } from "@/generated/prisma/client"
import { recordVersion, type StaleError } from "@/lib/record-version"

import { fail, ok, type DomainResult } from "./result"

// Liste fermée : le nom de table entre dans le SQL par ces constantes, jamais par une chaîne venue de l'extérieur (`prisma/locking.md`). Une fiche qui rejoint la protection ajoute sa ligne ici.
const LOCKABLE_TABLES = {
  AccountingRate: Prisma.raw('"freelance"."AccountingRate"'),
  ActivityReport: Prisma.raw('"freelance"."ActivityReport"'),
  Company: Prisma.raw('"freelance"."Company"'),
  ContractDocument: Prisma.raw('"freelance"."ContractDocument"'),
  Interview: Prisma.raw('"freelance"."Interview"'),
  Invoice: Prisma.raw('"freelance"."Invoice"'),
  MissionPhase: Prisma.raw('"freelance"."MissionPhase"'),
  Opportunity: Prisma.raw('"freelance"."Opportunity"'),
  ProspectingAction: Prisma.raw('"freelance"."ProspectingAction"'),
  Project: Prisma.raw('"public"."Project"'),
  Signal: Prisma.raw('"freelance"."Signal"'),
  Tag: Prisma.raw('"public"."Tag"'),
  WeeklyReview: Prisma.raw('"freelance"."WeeklyReview"'),
  Workstream: Prisma.raw('"freelance"."Workstream"'),
  WorkstreamDeliverable: Prisma.raw('"freelance"."WorkstreamDeliverable"'),
} as const

type LockableTable = keyof typeof LOCKABLE_TABLES

// À poser en premier ordre de la transaction de l'écriture : la version relue ensuite ne change plus avant elle.
export function lockRow(
  tx: Prisma.TransactionClient,
  table: LockableTable,
  id: string,
): Promise<unknown> {
  return tx.$queryRaw`SELECT id FROM ${LOCKABLE_TABLES[table]} WHERE id = ${id} FOR UPDATE`
}

// Lire les clés de fichier des livrables avant de supprimer le chantier : un dépôt en cours se termine d'abord.
// À poser après le verrou du chantier, jamais l'inverse (le dépôt ne prend pas celui du chantier).
export function lockWorkstreamDeliverables(
  tx: Prisma.TransactionClient,
  workstreamId: string,
): Promise<unknown> {
  return tx.$queryRaw`SELECT id FROM ${LOCKABLE_TABLES.WorkstreamDeliverable} WHERE "workstreamId" = ${workstreamId} ORDER BY id FOR UPDATE`
}

// `current` : version relue sous verrou (`null` si la fiche a disparu), `expected` : celle du formulaire à son ouverture.
export function checkRecordVersion(
  current: string | null,
  expected: string,
): DomainResult<true, { code: "not_found" } | StaleError> {
  if (current === null) return fail({ code: "not_found" })
  return current === expected ? ok(true) : fail({ code: "stale" })
}

// Fiche d'une seule table, dont `updatedAt` fait la version. `expected` absent (chemin agent) : aucun contrôle. `versionOf` pour une fiche à plusieurs tables.
export function checkRowVersion<T extends { updatedAt: Date }>(
  row: T | null,
  expected: string | undefined,
  versionOf: (row: T) => string = (stored) => recordVersion([stored.updatedAt]),
): DomainResult<true, { code: "not_found" } | StaleError> {
  if (expected === undefined) return ok(true)
  return checkRecordVersion(row && versionOf(row), expected)
}
