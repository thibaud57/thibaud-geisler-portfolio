import "server-only"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { assertNever } from "@/lib/assert-never"
import {
  loanIdSchema,
  placementStatementIdSchema,
  type LoanId,
  type PlacementStatementId,
} from "@/lib/ids"
import { addLoanDocument } from "@/server/finances/loans"
import { saveStatement, type StatementError } from "@/server/finances/placements"
import { notFoundMessage } from "@/server/mcp/results"
import { resolvedOrThrow } from "@/server/mcp/upload/attach"
import { fileOf, rejection, stored } from "@/server/mcp/upload/stored-file"
import {
  DOCUMENT_UPLOAD_EXTENSIONS,
  wrongSlot,
  type DomainUploads,
  type StoredUpload,
  type UploadStoreError,
  type UploadTarget,
} from "@/server/mcp/upload/targets"
import { findStatementRecord } from "@/server/queries/finance-records"
import { findLoanLabel } from "@/server/queries/finances"
import { fail, type DomainResult } from "@/server/result"

import { storedInput } from "./entities/placement-statement"
import { statementLabel } from "./views"

// Deux noms d'emplacement : le socle indexe les types acceptés par `slot`, pas par entité.
const DOCUMENT_SLOT = "document"
const REPORT_SLOT = "report"

const DOCS = `Targets: { entity: "loan", id, slot: "${DOCUMENT_SLOT}", name } adds a document to a loan (finances_search gives its id). name is the file name without its extension, such as "Offre de prêt": the extension comes from the file type, so "offre.pdf" would be stored as "offre.pdf.pdf". { entity: "placement-statement", id, slot: "${REPORT_SLOT}" } sets or replaces the report of a statement (finances_query gives its id) and takes no name. There is no fixed file: leave file out. The answer of the upload gives the key of the stored file, and its cascade the key of the report it replaced.`

type Resolution =
  | { message: string }
  | { kind: "document"; id: LoanId; name: string }
  | { kind: "report"; id: PlacementStatementId }

function resolveTarget(target: UploadTarget): Resolution {
  if (target.kind === "file") {
    return {
      message:
        'The finances domain has no fixed file to replace. Pass entity "loan" or "placement-statement", with id and slot.',
    }
  }
  switch (target.entity) {
    case "loan": {
      if (target.slot !== DOCUMENT_SLOT) return { message: wrongSlot("A loan", DOCUMENT_SLOT) }
      if (target.name === undefined) {
        return {
          message:
            "A loan document needs name: a short label of the file, such as the kind of document. Call finances_upload again with name.",
        }
      }
      const id = loanIdSchema.safeParse(target.id)
      return id.success
        ? { kind: "document", id: id.data, name: target.name }
        : { message: notFoundMessage("finances", "loan") }
    }
    case "placement-statement": {
      if (target.slot !== REPORT_SLOT) return { message: wrongSlot("A statement", REPORT_SLOT) }
      if (target.name !== undefined) {
        return { message: "A statement report takes no name: leave name out." }
      }
      const id = placementStatementIdSchema.safeParse(target.id)
      return id.success
        ? { kind: "report", id: id.data }
        : { message: notFoundMessage("finances", "statement") }
    }
    default:
      return { message: `Unknown entity "${target.entity}" for the finances domain.` }
  }
}

async function checkRecord(resolution: Exclude<Resolution, { message: string }>) {
  switch (resolution.kind) {
    case "document":
      return (await findLoanLabel(resolution.id)) === null
        ? notFoundMessage("finances", "loan")
        : null
    case "report":
      return (await findStatementRecord(resolution.id)) === null
        ? notFoundMessage("finances", "statement")
        : null
    default:
      return assertNever(resolution)
  }
}

// Les valeurs renvoyées sont celles du relevé : un refus vient d'elles ou d'une écriture survenue depuis leur lecture.
function reportRejection(error: StatementError): UploadStoreError {
  switch (error.code) {
    case "stale":
      return {
        code: "file_rejected",
        reason:
          "The placement of this statement changed while the report was being stored, so nothing was written. Check the statement with finances_fetch.",
      }
    case "statement_in_future":
    case "statement_date_taken":
    case "paid_in_on_first":
      return {
        code: "file_rejected",
        reason: `The report is not attached: the stored values of the statement are refused (${error.code}). Read it with finances_fetch and correct it with finances_update.`,
      }
    case "not_found":
    case "file_empty":
    case "file_too_large":
    case "file_type_mismatch":
    case "file_type_not_allowed":
      return rejection(error)
    default:
      return assertNever(error)
  }
}

type DepositedFile = Parameters<DomainUploads["store"]>[1]

async function storeDocument(
  { id, name }: { id: LoanId; name: string },
  { bytes, extension }: DepositedFile,
): Promise<DomainResult<StoredUpload, UploadStoreError>> {
  const added = await addLoanDocument(id, fileOf(name, extension, bytes))
  if (!added.ok) return fail(rejection(added.error))
  // Un document s'ajoute, il n'en remplace aucun.
  return stored({ ...added.value, previousFileKey: null }, revalidateAdminPages)
}

// Le rapport s'écrit avec le relevé entier : ses valeurs et sa version repartent telles quelles.
async function storeReport(
  id: PlacementStatementId,
  { bytes, extension }: DepositedFile,
): Promise<DomainResult<StoredUpload, UploadStoreError>> {
  const statement = await findStatementRecord(id)
  if (statement === null) return fail({ code: "target_gone" })

  const saved = await saveStatement(
    id,
    storedInput(statement),
    fileOf(statementLabel(statement), extension, bytes),
    statement.version,
  )
  if (!saved.ok) {
    // Supprimé par l'application, le relevé rend `stale` : la version du placement a changé avec lui.
    const gone = saved.error.code === "stale" && (await findStatementRecord(id)) === null
    return fail(gone ? { code: "target_gone" } : reportRejection(saved.error))
  }

  const { fileKey, previousFileKey } = saved.value
  if (fileKey === null) throw new Error("A write with a file returns its key")
  return stored({ fileKey, previousFileKey }, revalidateAdminPages)
}

export const financesUploads: DomainUploads = {
  docs: DOCS,
  entities: ["loan", "placement-statement"],
  slots: { [DOCUMENT_SLOT]: DOCUMENT_UPLOAD_EXTENSIONS, [REPORT_SLOT]: DOCUMENT_UPLOAD_EXTENSIONS },
  files: {},
  async check(target) {
    const resolution = resolveTarget(target)
    if ("message" in resolution) return resolution.message
    return checkRecord(resolution)
  },
  async store(target, file) {
    const resolution = resolvedOrThrow(resolveTarget(target))
    switch (resolution.kind) {
      case "document":
        return storeDocument(resolution, file)
      case "report":
        return storeReport(resolution.id, file)
      default:
        return assertNever(resolution)
    }
  },
}
