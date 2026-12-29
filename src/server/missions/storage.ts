import "server-only"
import { MISSION_FOLDER } from "@/lib/asset-keys"
import { type Extension, extensionIn, mimeOf } from "@/lib/file-types"
import { logger } from "@/lib/logger"
import {
  MISSION_DOCUMENT_EXTENSIONS,
  type MissionDocumentExtension,
} from "@/lib/missions/document-files"
import { deleteAssetObject, putAsset } from "@/server/assets/buckets"
import { checkDeposit, type DepositError } from "@/server/file-proof"
import { type DomainResult, fail, ok } from "@/server/result"

export type MissionFileError = DepositError | { code: "file_type_not_allowed" }

export interface CheckedMissionFile<E extends Extension> {
  readonly extension: E
  readonly bytes: Uint8Array
}

export async function checkFile<const S extends readonly Extension[]>(
  file: File,
  allowed: S,
): Promise<DomainResult<CheckedMissionFile<S[number]>, MissionFileError>> {
  const extension = extensionIn(allowed, file.name)
  if (extension === null) return fail({ code: "file_type_not_allowed" })

  const deposit = await checkDeposit(
    { size: file.size, read: async () => new Uint8Array(await file.arrayBuffer()) },
    extension,
  )
  if (!deposit.ok) return deposit

  return ok({ extension, bytes: deposit.value })
}

export const checkMissionFile = (file: File) => checkFile(file, MISSION_DOCUMENT_EXTENSIONS)

// Les constructeurs de clés (`asset-keys.ts`) bornent le dossier.
export async function putMissionFile(
  key: string,
  bytes: Uint8Array,
  contentType: string,
  folder: string,
): Promise<void> {
  if (!key.startsWith(`${folder}/`)) {
    throw new Error(`Clé hors de ${folder} : ${key}`)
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
  folder: string,
  orphanEvent: string,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E>> {
  await putMissionFile(stored.fileKey, bytes, contentType, folder)

  try {
    const result = await write(stored)
    if (!result.ok) await discardMissionFile(stored.fileKey, orphanEvent)
    return result
  } catch (err) {
    await discardMissionFile(stored.fileKey, orphanEvent)
    throw err
  }
}

type MissionFileCheck<X extends Extension> = (
  file: File,
) => Promise<DomainResult<CheckedMissionFile<X>, MissionFileError>>

// `check` fixe les extensions acceptées, que `keyOf` reçoit ; `folder` borne la clé écrite.
export async function withCheckedStoredFile<T, E extends { code: string }, X extends Extension>(
  file: File,
  check: MissionFileCheck<X>,
  folder: string,
  keyOf: (token: string, extension: X) => string,
  orphanEvent: string,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E | MissionFileError>> {
  const checked = await check(file)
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
    folder,
    orphanEvent,
    write,
  )
}

export const withStoredMissionFile = <T, E extends { code: string }>(
  file: File,
  keyOf: (token: string, extension: MissionDocumentExtension) => string,
  orphanEvent: string,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
) => withCheckedStoredFile(file, checkMissionFile, MISSION_FOLDER, keyOf, orphanEvent, write)

type WithStoredFile = <T, E extends { code: string }>(
  file: File,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
) => Promise<DomainResult<T, E | MissionFileError>>

// Fichier facultatif d'une écriture (facture, achat, relevé, etc.) : sans lui, rien à déposer.
export function withOptionalFile<T, E extends { code: string }>(
  file: File | null,
  withStoredFile: WithStoredFile,
  write: (stored: StoredMissionFile | null) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E | MissionFileError>> {
  return file === null ? write(null) : withStoredFile(file, write)
}
