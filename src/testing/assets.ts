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
