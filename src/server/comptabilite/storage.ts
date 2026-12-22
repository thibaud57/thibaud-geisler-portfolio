import "server-only"
import { ACCOUNTING_FOLDER, invoiceFileKey } from "@/lib/asset-keys"
import { INVOICE_FILE_EXTENSIONS } from "@/lib/comptabilite/invoice-files"
import {
  checkFile,
  discarderOf,
  type StoredMissionFile,
  withCheckedStoredFile,
} from "@/server/missions/storage"
import type { DomainResult } from "@/server/result"

const ORPHAN_EVENT = "invoice:orphan_file"

const checkInvoiceFile = (file: File) => checkFile(file, INVOICE_FILE_EXTENSIONS)

export const withStoredInvoiceFile = <T, E extends { code: string }>(
  file: File,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
) =>
  withCheckedStoredFile(
    file,
    checkInvoiceFile,
    ACCOUNTING_FOLDER,
    invoiceFileKey,
    ORPHAN_EVENT,
    write,
  )

export const discardInvoiceFile = discarderOf(ORPHAN_EVENT)
