import type { Extension } from "@/lib/file-types"

export const INVOICE_FILE_EXTENSIONS = ["pdf"] as const satisfies readonly Extension[]

export type InvoiceFileExtension = (typeof INVOICE_FILE_EXTENSIONS)[number]
