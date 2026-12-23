import "server-only"

import { assertNever } from "@/lib/assert-never"
import { fileCascade } from "@/server/mcp/entity-definition"
import type { MissionFileError, StoredFileChange } from "@/server/missions/storage"
import { ok, type DomainResult } from "@/server/result"

import type { StoredUpload, UploadExtension, UploadStoreError } from "./targets"

// Ce que partagent les cibles qui rattachent leur fichier par une fonction de domaine.

// Le nom affiché du fichier : la fiche et l'extension du type, sans les caractères qu'un nom de fichier refuse.
const fileNameOf = (label: string, extension: UploadExtension): string =>
  `${label.replace(/[\\/:*?"<>|]/g, "-")}.${extension}`

export const fileOf = (label: string, extension: UploadExtension, bytes: Uint8Array): File =>
  new File([new Uint8Array(bytes)], fileNameOf(label, extension))

export function rejection(error: { code: "not_found" } | MissionFileError): UploadStoreError {
  switch (error.code) {
    case "not_found":
      return { code: "target_gone" }
    case "file_empty":
      return { code: "file_rejected", reason: "The file is empty. Send a file with content." }
    case "file_too_large":
      return { code: "file_rejected", reason: "The file is too large. Send a smaller file." }
    case "file_type_mismatch":
      return {
        code: "file_rejected",
        reason:
          "The content of the file does not match the announced type. Send a file really of that type.",
      }
    case "file_type_not_allowed":
      return { code: "file_rejected", reason: "This file type is not accepted for this target." }
    default:
      return assertNever(error)
  }
}

// La clé retirée par un remplacement n'est rendue que si le fichier a changé.
export function stored(
  { fileKey, previousFileKey }: StoredFileChange,
  invalidate: () => void,
): DomainResult<StoredUpload, UploadStoreError> {
  invalidate()
  return ok({
    key: fileKey,
    path: null,
    cascade: fileCascade(
      previousFileKey === null || previousFileKey === fileKey ? [] : [previousFileKey],
    ),
  })
}
