import "server-only"
import { ListObjectsV2Command, type S3Client } from "@aws-sdk/client-s3"

import { nameOfAssetKey, type AssetTile } from "@/lib/assets"
import { vatDeclarationName } from "@/lib/comptabilite/declarations"
import { formatMonthYear } from "@/lib/date-time"
import { CONTRACT_DOCUMENT_KIND_LABELS } from "@/lib/missions/contract-documents"
import { missionClientOf } from "@/lib/missions/missions"
import { prisma } from "@/lib/prisma"
import { adminR2, r2, R2_ADMIN_BUCKET, R2_BUCKET } from "@/lib/r2"

export interface AssetEntry {
  key: string
  size: number
  lastModified?: Date
}

async function listBucket(
  client: S3Client,
  bucket: string,
  prefix?: string,
): Promise<AssetEntry[]> {
  const entries: AssetEntry[] = []
  let continuationToken: string | undefined

  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    )

    for (const object of page.Contents ?? []) {
      if (object.Key) {
        entries.push({
          key: object.Key,
          size: object.Size ?? 0,
          lastModified: object.LastModified,
        })
      }
    }

    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined
  } while (continuationToken)

  return entries
}

export async function listAssets(prefix?: string): Promise<AssetEntry[]> {
  const entries = await listBucket(r2, R2_BUCKET, prefix)
  return entries.sort((a, b) => a.key.localeCompare(b.key))
}

export async function listAdminAssets(prefix?: string): Promise<AssetEntry[]> {
  const entries = await listBucket(adminR2, R2_ADMIN_BUCKET, prefix)
  return entries.sort((a, b) => a.key.localeCompare(b.key))
}

export type AssetUsage = Map<string, string[]>

interface ProjectAssetRecord {
  coverFilename: string | null
  caseStudyMarkdownFr: string | null
  caseStudyMarkdownEn: string | null
}

// Les trois façons dont un projet peut référencer un asset (une correspondance exacte pour la
// couverture, une sous-chaîne pour le markdown de chaque locale du case study).
const PROJECT_ASSET_REFERENCES: readonly ((project: ProjectAssetRecord, key: string) => boolean)[] =
  [
    (project, key) => project.coverFilename === key,
    (project, key) => (project.caseStudyMarkdownFr ?? "").includes(key),
    (project, key) => (project.caseStudyMarkdownEn ?? "").includes(key),
  ]

// Fichier d'une fiche, stocké sous une clé à jeton.
interface RecordFile {
  readonly name: string
  readonly usage: string
}

export interface AssetReferences {
  projects: (ProjectAssetRecord & { titleFr: string })[]
  companies: { name: string; logoFilename: string | null }[]
  recordFiles: ReadonlyMap<string, RecordFile>
}

export async function loadAssetReferences(): Promise<AssetReferences> {
  const [
    projects,
    companies,
    contractDocuments,
    activityReportDocuments,
    invoices,
    urssafDeclarations,
    vatDeclarations,
    purchases,
    loanDocuments,
    placementReports,
  ] = await Promise.all([
    prisma.project.findMany({
      select: {
        titleFr: true,
        coverFilename: true,
        caseStudyMarkdownFr: true,
        caseStudyMarkdownEn: true,
      },
    }),
    prisma.company.findMany({ select: { name: true, logoFilename: true } }),
    prisma.contractDocument.findMany({
      where: { fileKey: { not: null } },
      select: { fileKey: true, fileName: true, kind: true, company: { select: { name: true } } },
    }),
    prisma.activityReportDocument.findMany({
      select: {
        fileKey: true,
        fileName: true,
        report: {
          select: {
            month: true,
            opportunity: {
              select: {
                client: { select: { name: true } },
                intermediary: { select: { name: true } },
              },
            },
          },
        },
      },
    }),
    prisma.invoice.findMany({
      where: { fileKey: { not: null } },
      select: {
        fileKey: true,
        fileName: true,
        number: true,
        opportunity: {
          select: {
            client: { select: { name: true } },
            intermediary: { select: { name: true } },
          },
        },
      },
    }),
    prisma.urssafDeclaration.findMany({
      where: { fileKey: { not: null } },
      select: { fileKey: true, fileName: true, month: true },
    }),
    prisma.vatDeclaration.findMany({
      where: { fileKey: { not: null } },
      select: { fileKey: true, fileName: true, kind: true, periodStart: true },
    }),
    prisma.purchase.findMany({
      where: { fileKey: { not: null } },
      select: { fileKey: true, fileName: true, label: true, supplier: true },
    }),
    prisma.loanDocument.findMany({
      select: { fileKey: true, fileName: true, loan: { select: { name: true } } },
    }),
    prisma.placementStatement.findMany({
      where: { fileKey: { not: null } },
      select: { fileKey: true, fileName: true, placement: { select: { name: true } } },
    }),
  ])
  const declarations = [
    ...urssafDeclarations.map(({ month, ...file }) => ({
      ...file,
      usage: `Déclaration URSSAF ${formatMonthYear(month)}`,
    })),
    ...vatDeclarations.map((declaration) => ({
      fileKey: declaration.fileKey,
      fileName: declaration.fileName,
      usage: vatDeclarationName(declaration),
    })),
  ]
  return {
    projects,
    companies,
    recordFiles: new Map([
      ...contractDocuments.flatMap(({ fileKey, fileName, kind, company }) =>
        fileKey === null
          ? []
          : [
              [
                fileKey,
                {
                  name: fileName ?? nameOfAssetKey(fileKey),
                  usage: `${CONTRACT_DOCUMENT_KIND_LABELS[kind]} · ${company.name}`,
                },
              ] as const,
            ],
      ),
      ...activityReportDocuments.map(({ fileKey, fileName, report }) => {
        const client = missionClientOf(report.opportunity)
        const month = `CRA ${formatMonthYear(report.month)}`
        return [
          fileKey,
          { name: fileName, usage: client ? `${month} · ${client.name}` : month },
        ] as const
      }),
      ...invoices.flatMap(({ fileKey, fileName, number, opportunity }) => {
        if (fileKey === null) return []
        const client = missionClientOf(opportunity)
        const label = `Facture ${number}`
        return [
          [
            fileKey,
            {
              name: fileName ?? nameOfAssetKey(fileKey),
              usage: client ? `${label} · ${client.name}` : label,
            },
          ] as const,
        ]
      }),
      ...purchases.flatMap(({ fileKey, fileName, label, supplier }) =>
        fileKey === null
          ? []
          : [
              [
                fileKey,
                {
                  name: fileName ?? nameOfAssetKey(fileKey),
                  usage: `Achat ${label} · ${supplier}`,
                },
              ] as const,
            ],
      ),
      ...loanDocuments.map(
        ({ fileKey, fileName, loan }) => [fileKey, { name: fileName, usage: loan.name }] as const,
      ),
      ...placementReports.flatMap(({ fileKey, fileName, placement }) =>
        fileKey === null
          ? []
          : [
              [
                fileKey,
                { name: fileName ?? nameOfAssetKey(fileKey), usage: placement.name },
              ] as const,
            ],
      ),
      ...declarations.flatMap(({ fileKey, fileName, usage }) =>
        fileKey === null
          ? []
          : [[fileKey, { name: fileName ?? nameOfAssetKey(fileKey), usage }] as const],
      ),
    ]),
  }
}

// Registre unique des références d'une clé : écran Assets, suppression et ramassage des orphelins le parcourent tous.
export function matchAssetUsage(references: AssetReferences, keys: readonly string[]): AssetUsage {
  return new Map(
    keys.map((key) => {
      const record = references.recordFiles.get(key)
      const usedBy = [
        ...references.projects
          .filter((project) => PROJECT_ASSET_REFERENCES.some((matches) => matches(project, key)))
          .map((project) => project.titleFr),
        ...references.companies
          .filter((company) => company.logoFilename === key)
          .map((company) => company.name),
        ...(record ? [record.usage] : []),
      ]
      return [key, [...new Set(usedBy)]] as const
    }),
  )
}

export function toAssetTiles(
  references: AssetReferences,
  assets: readonly AssetEntry[],
): AssetTile[] {
  const usage = matchAssetUsage(
    references,
    assets.map(({ key }) => key),
  )
  return assets.map(({ key, size }) => ({
    key,
    size,
    name: references.recordFiles.get(key)?.name ?? nameOfAssetKey(key),
    usedBy: usage.get(key) ?? [],
  }))
}
