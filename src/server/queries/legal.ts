import "server-only"
import { cacheLife, cacheTag } from "next/cache"
import { companyIdSchema, publisherIdSchema, type CompanyId, type PublisherId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { RetentionPolicyKey } from "@/lib/schemas/legal-keys"

export const PUBLISHER_SLUG = "thibaud"

// Sans `"use cache"` : une écriture a besoin de l'éditeur tel qu'il est en base.
export async function findPublisherId(): Promise<PublisherId | null> {
  const publisher = await prisma.publisher.findFirst({
    where: { legalEntity: { slug: PUBLISHER_SLUG } },
    select: { id: true },
  })
  return publisher ? publisherIdSchema.parse(publisher.id) : null
}

export async function findPublisherCompanyId(): Promise<CompanyId | null> {
  const company = await prisma.company.findFirst({
    where: { legalEntity: { slug: PUBLISHER_SLUG } },
    select: { id: true },
  })
  return company ? companyIdSchema.parse(company.id) : null
}

export async function findPublisherVatLiableSince(): Promise<{
  vatLiableSince: Date | null
} | null> {
  return prisma.publisher.findFirst({
    where: { legalEntity: { slug: PUBLISHER_SLUG } },
    select: { vatLiableSince: true },
  })
}

export async function getPublisher() {
  "use cache"
  cacheLife("days")
  cacheTag("legal-entity")
  return prisma.legalEntity.findUnique({
    where: { slug: PUBLISHER_SLUG },
    include: { address: true, publisher: true },
  })
}

export async function getDataProcessors() {
  "use cache"
  cacheLife("days")
  cacheTag("legal-entity")
  const processings = await prisma.dataProcessing.findMany({
    orderBy: { displayOrder: "asc" },
    include: {
      processor: { include: { address: true } },
      transfers: { orderBy: { country: "asc" } },
    },
  })
  return processings.map(({ processor, ...processing }) => ({
    ...processor,
    processing: {
      ...processing,
      retentionPolicyKey: RetentionPolicyKey.parse(processing.retentionPolicyKey),
    },
  }))
}

export async function getHostingProvider() {
  "use cache"
  cacheLife("days")
  cacheTag("legal-entity")
  const processing = await prisma.dataProcessing.findFirst({
    where: { kind: "HOSTING" },
    include: { processor: { include: { address: true } } },
  })
  if (!processing) return null
  const { processor, ...processingFields } = processing
  return { ...processor, processing: processingFields }
}
