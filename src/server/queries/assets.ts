import "server-only"
import { ListObjectsV2Command, type S3Client } from "@aws-sdk/client-s3"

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

// Un fichier de mission ou de comptabilité (bucket admin) n'a pas de slug à citer : le rattachement se nomme par sa nature.
export const CONTRACT_DOCUMENT_USAGE_LABEL = "Pièce contractuelle"
export const ACTIVITY_REPORT_DOCUMENT_USAGE_LABEL = "Document de CRA"
export const DELIVERABLE_USAGE_LABEL = "Livrable"
export const INVOICE_USAGE_LABEL = "Facture"

export interface AssetReferences {
  projects: (ProjectAssetRecord & { slug: string })[]
  companies: { slug: string; logoFilename: string | null }[]
  contractDocumentKeys: ReadonlySet<string>
  activityReportDocumentKeys: ReadonlySet<string>
  deliverableKeys: ReadonlySet<string>
  invoiceKeys: ReadonlySet<string>
}

export async function loadAssetReferences(): Promise<AssetReferences> {
  const [projects, companies, contractDocuments, activityReportDocuments, deliverables, invoices] =
    await Promise.all([
      prisma.project.findMany({
        select: {
          slug: true,
          coverFilename: true,
          caseStudyMarkdownFr: true,
          caseStudyMarkdownEn: true,
        },
      }),
      prisma.company.findMany({ select: { slug: true, logoFilename: true } }),
      prisma.contractDocument.findMany({
        where: { fileKey: { not: null } },
        select: { fileKey: true },
      }),
      prisma.activityReportDocument.findMany({ select: { fileKey: true } }),
      prisma.workstreamDeliverable.findMany({
        where: { fileKey: { not: null } },
        select: { fileKey: true },
      }),
      prisma.invoice.findMany({ where: { fileKey: { not: null } }, select: { fileKey: true } }),
    ])
  return {
    projects,
    companies,
    contractDocumentKeys: new Set(contractDocuments.flatMap(({ fileKey }) => fileKey ?? [])),
    activityReportDocumentKeys: new Set(activityReportDocuments.map(({ fileKey }) => fileKey)),
    deliverableKeys: new Set(deliverables.flatMap(({ fileKey }) => fileKey ?? [])),
    invoiceKeys: new Set(invoices.flatMap(({ fileKey }) => fileKey ?? [])),
  }
}

// Registre unique des références d'une clé : écran Assets, suppression et ramassage des orphelins le parcourent tous.
export function matchAssetUsage(references: AssetReferences, keys: readonly string[]): AssetUsage {
  return new Map(
    keys.map((key) => {
      const usedBy = [
        ...references.projects
          .filter((project) => PROJECT_ASSET_REFERENCES.some((matches) => matches(project, key)))
          .map((project) => project.slug),
        ...references.companies
          .filter((company) => company.logoFilename === key)
          .map((company) => company.slug),
        ...(references.contractDocumentKeys.has(key) ? [CONTRACT_DOCUMENT_USAGE_LABEL] : []),
        ...(references.activityReportDocumentKeys.has(key)
          ? [ACTIVITY_REPORT_DOCUMENT_USAGE_LABEL]
          : []),
        ...(references.deliverableKeys.has(key) ? [DELIVERABLE_USAGE_LABEL] : []),
        ...(references.invoiceKeys.has(key) ? [INVOICE_USAGE_LABEL] : []),
      ]
      return [key, usedBy] as const
    }),
  )
}
