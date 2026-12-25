import "server-only"
import {
  ACCOUNTING_FOLDER,
  declarationFileKey,
  invoiceFileKey,
  purchaseFileKey,
} from "@/lib/asset-keys"
import { INVOICE_FILE_EXTENSIONS } from "@/lib/comptabilite/invoice-files"
import {
  checkFile,
  checkMissionFile,
  discarderOf,
  type StoredMissionFile,
  withCheckedStoredFile,
} from "@/server/missions/storage"
import type { DomainResult } from "@/server/result"

const INVOICE_ORPHAN_EVENT = "invoice:orphan_file"
const DECLARATION_ORPHAN_EVENT = "declaration:orphan_file"
const PURCHASE_ORPHAN_EVENT = "purchase:orphan_file"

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
    INVOICE_ORPHAN_EVENT,
    write,
  )

export const discardInvoiceFile = discarderOf(INVOICE_ORPHAN_EVENT)

export const withStoredDeclarationFile = <T, E extends { code: string }>(
  file: File,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
) =>
  withCheckedStoredFile(
    file,
    checkMissionFile,
    ACCOUNTING_FOLDER,
    declarationFileKey,
    DECLARATION_ORPHAN_EVENT,
    write,
  )

export const discardDeclarationFile = discarderOf(DECLARATION_ORPHAN_EVENT)

export const withStoredPurchaseFile = <T, E extends { code: string }>(
  file: File,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
) =>
  withCheckedStoredFile(
    file,
    checkMissionFile,
    ACCOUNTING_FOLDER,
    purchaseFileKey,
    PURCHASE_ORPHAN_EVENT,
    write,
  )

export const discardPurchaseFile = discarderOf(PURCHASE_ORPHAN_EVENT)
