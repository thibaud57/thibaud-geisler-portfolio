import "server-only"
import { MISSION_FOLDER } from "@/lib/asset-keys"
import { extensionIn, mimeOf } from "@/lib/file-types"
import { logger } from "@/lib/logger"
import {
  MISSION_DOCUMENT_EXTENSIONS,
  type MissionDocumentExtension,
} from "@/lib/missions/document-files"
import { deleteAssetObject, putAsset } from "@/server/assets/buckets"
import { checkDeposit, type DepositError } from "@/server/file-proof"
import { type DomainResult, fail, ok } from "@/server/result"

export type MissionFileError = DepositError | { code: "file_type_not_allowed" }

interface CheckedMissionFile {
  readonly extension: MissionDocumentExtension
  readonly bytes: Uint8Array
}

export async function checkMissionFile(
  file: File,
): Promise<DomainResult<CheckedMissionFile, MissionFileError>> {
  const extension = extensionIn(MISSION_DOCUMENT_EXTENSIONS, file.name)
  if (extension === null) return fail({ code: "file_type_not_allowed" })

  const deposit = await checkDeposit(
    { size: file.size, read: async () => new Uint8Array(await file.arrayBuffer()) },
    extension,
  )
  if (!deposit.ok) return deposit

  return ok({ extension, bytes: deposit.value })
}

// Les constructeurs de clés (`asset-keys.ts`) bornent le dossier.
export async function putMissionFile(
  key: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  if (!key.startsWith(`${MISSION_FOLDER}/`)) {
    throw new Error(`Clé hors de ${MISSION_FOLDER} : ${key}`)
  }

  await putAsset(key, bytes, contentType)
}

export function newFileToken(): string {
  return crypto.randomUUID()
}

export interface StoredMissionFile {
  fileKey: string
  fileName: string
  size: number
}

export interface StoredFileChange {
  fileKey: string
  previousFileKey: string | null
}

// Un objet que R2 refuse de supprimer reste orphelin : il se signale sans défaire l'écriture déjà validée.
async function discardMissionFile(fileKey: string, orphanEvent: string): Promise<void> {
  try {
    await deleteAssetObject(fileKey)
  } catch (err) {
    logger.warn({ err, event: orphanEvent, key: fileKey })
  }
}

export const discarderOf =
  (orphanEvent: string) =>
  (fileKey: string): Promise<void> =>
    discardMissionFile(fileKey, orphanEvent)

// Le dépôt précède l'écriture en base : un objet déposé dont l'écriture lève ou échoue est retiré.
async function withStoredObject<T, E extends { code: string }>(
  stored: StoredMissionFile,
  bytes: Uint8Array,
  contentType: string,
  orphanEvent: string,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E>> {
  await putMissionFile(stored.fileKey, bytes, contentType)

  try {
    const result = await write(stored)
    if (!result.ok) await discardMissionFile(stored.fileKey, orphanEvent)
    return result
  } catch (err) {
    await discardMissionFile(stored.fileKey, orphanEvent)
    throw err
  }
}

export async function withStoredMissionFile<T, E extends { code: string }>(
  file: File,
  keyOf: (token: string, extension: MissionDocumentExtension) => string,
  orphanEvent: string,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E | MissionFileError>> {
  const checked = await checkMissionFile(file)
  if (!checked.ok) return checked

  const stored: StoredMissionFile = {
    fileKey: keyOf(newFileToken(), checked.value.extension),
    fileName: file.name,
    size: file.size,
  }
  return withStoredObject(
    stored,
    checked.value.bytes,
    mimeOf(checked.value.extension),
    orphanEvent,
    write,
  )
}
