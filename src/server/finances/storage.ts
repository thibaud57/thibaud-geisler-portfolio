import "server-only"

import { FINANCE_FOLDER } from "@/lib/asset-keys"
import type { Extension } from "@/lib/file-types"
import {
  checkFile,
  discarderOf,
  type StoredMissionFile,
  withCheckedStoredFile,
} from "@/server/missions/storage"
import type { DomainResult } from "@/server/result"

export const putFinanceFile = <T, E extends { code: string }, X extends Extension>(
  file: File,
  allowed: readonly X[],
  keyOf: (token: string, extension: X) => string,
  orphanEvent: string,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
) =>
  withCheckedStoredFile(
    file,
    (deposit) => checkFile(deposit, allowed),
    FINANCE_FOLDER,
    keyOf,
    orphanEvent,
    write,
  )

// Après le commit de l'écriture seulement : une suppression annulée garde ses objets.
export async function discardFinanceFiles(
  fileKeys: readonly string[],
  orphanEvent: string,
): Promise<void> {
  await Promise.all(fileKeys.map(discarderOf(orphanEvent)))
}
