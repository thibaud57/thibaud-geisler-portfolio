import type { VatDeclarationKind } from "@/generated/prisma/client"

// Lignes que `loadAssetReferences` lit, pour les tests qui mockent Prisma.

export const contractDocumentRow = (fileKey: string) => ({
  fileKey,
  fileName: "contrat.pdf",
  kind: "CONTRAT" as const,
  company: { name: "Acme" },
})

export const activityReportDocumentRow = (fileKey: string) => ({
  fileKey,
  fileName: "capture.png",
  report: {
    month: new Date("2027-01-01"),
    opportunity: { client: { name: "Acme" }, intermediary: null },
  },
})

export const invoiceRow = (fileKey: string) => ({
  fileKey,
  fileName: "facture.pdf",
  number: "F202701-1",
  opportunity: { client: { name: "Acme" }, intermediary: null },
})

export const purchaseRow = (fileKey: string) => ({
  fileKey,
  fileName: "achat.pdf",
  label: "Écran 27 pouces",
  supplier: "Acme Store",
})

export const urssafDeclarationRow = (fileKey: string) => ({
  fileKey,
  fileName: "attestation.pdf",
  month: new Date("2027-02-01"),
})

export const vatDeclarationRow = (
  fileKey: string,
  period: { kind: VatDeclarationKind; periodStart: Date } = {
    kind: "CA3_MENSUELLE",
    periodStart: new Date("2027-01-01"),
  },
) => ({ fileKey, fileName: "accuse.pdf", ...period })
