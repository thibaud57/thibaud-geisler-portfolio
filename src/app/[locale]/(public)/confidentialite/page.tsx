import type { Metadata, ResolvingMetadata } from "next"
import { io } from "next/cache"
import type { Locale } from "next-intl"
import { getTranslations } from "next-intl/server"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { OpenCookiePreferencesButton } from "@/components/features/public/legal/OpenCookiePreferencesButton"
import { PageShell } from "@/components/layout/public/PageShell"
import { MarkdownContent } from "@/components/markdown/MarkdownContent"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { StackedSkeleton } from "@/components/ui/stacked-skeleton"
import { setupLocalePage } from "@/i18n/locale-guard"
import { countryName } from "@/lib/crm/legal-entities"
import { groupByFramework } from "@/lib/legal/transfer-groups"
import { loadLegalContent } from "@/lib/legal/load-legal-content"
import { LINK_CLASS } from "@/lib/typography"
import { indexable } from "@/config/indexing"
import { buildPageMetadata, resolveParentOgImages, setupLocaleMetadata } from "@/lib/seo"
import { getDataProcessors, getPublisher } from "@/server/queries/legal"

export async function generateMetadata(
  { params }: PageProps<"/[locale]/confidentialite">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const [{ locale, t }, parentImages] = await Promise.all([
    setupLocaleMetadata(params),
    resolveParentOgImages(parent),
  ])
  return buildPageMetadata({
    locale,
    path: "/confidentialite",
    title: t("privacyPolicyTitle"),
    description: t("privacyPolicyDescription"),
    siteName: t("siteTitle"),
    indexable,
    ogType: "website",
    parentOpenGraphImages: parentImages.og,
    parentTwitterImages: parentImages.twitter,
  })
}

export default async function ConfidentialitePage({
  params,
}: PageProps<"/[locale]/confidentialite">) {
  const { locale } = await setupLocalePage(params)
  const t = await getTranslations("PrivacyPolicy")

  return (
    <PageShell title={t("title")} subtitle={t("lastUpdated")}>
      <Suspense
        fallback={
          <StackedSkeleton
            heights={[
              "h-[599px] sm:h-[328px]",
              "h-[959px] sm:h-[525px]",
              "h-[959px] sm:h-[525px]",
              "h-[599px] sm:h-[328px]",
            ]}
          />
        }
      >
        <ConfidentialiteContentAsync locale={locale} />
      </Suspense>
    </PageShell>
  )
}

async function ConfidentialiteContentAsync({ locale }: { locale: Locale }) {
  await io()
  const [t, tLegal, tRetention, publisher, processors, introContent, cookiesContent] =
    await Promise.all([
      getTranslations("PrivacyPolicy"),
      getTranslations("Legal"),
      getTranslations("Legal.retention"),
      getPublisher(),
      getDataProcessors(),
      loadLegalContent(locale, "confidentialite-intro"),
      loadLegalContent(locale, "confidentialite-cookies"),
    ])

  if (!publisher?.publisher) notFound()
  const pub = publisher.publisher

  const transfersOutsideEu = processors.filter((entry) => entry.processing.transfers.length > 0)

  return (
    <div className="space-y-12">
      <MarkdownContent markdown={introContent} />

      <section className="flex flex-col gap-6">
        <h2>{t("recipients.title")}</h2>
        <p className="text-muted-foreground">{t("recipients.intro")}</p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("recipients.tableHeaders.name")}</TableHead>
              <TableHead>{t("recipients.tableHeaders.role")}</TableHead>
              <TableHead>{t("recipients.tableHeaders.purpose")}</TableHead>
              <TableHead>{t("recipients.tableHeaders.dataCategories")}</TableHead>
              <TableHead>{t("recipients.tableHeaders.headquarters")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {processors.map((entry) => {
              const purpose =
                locale === "fr" ? entry.processing.purposeFr : entry.processing.purposeEn
              const country = entry.address ? countryName(entry.address.country, locale) : null
              return (
                <TableRow key={entry.processing.slug}>
                  <TableCell className="font-medium">{entry.name}</TableCell>
                  <TableCell>{tLegal(`processingKind.${entry.processing.kind}`)}</TableCell>
                  <TableCell className="whitespace-normal">{purpose}</TableCell>
                  <TableCell className="whitespace-normal">
                    {entry.processing.dataCategories
                      .map((category) => tLegal(`dataCategory.${category}`))
                      .join(", ")}
                  </TableCell>
                  <TableCell>{country}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </section>

      <section className="flex flex-col gap-6">
        <h2>{t("retention.title")}</h2>
        <p className="text-muted-foreground">{t("retention.intro")}</p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("retention.tableHeaders.processor")}</TableHead>
              <TableHead>{t("retention.tableHeaders.duration")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {processors.map((entry) => (
              <TableRow key={entry.processing.slug}>
                <TableCell className="font-medium">
                  {entry.name} ({tLegal(`processingKind.${entry.processing.kind}`)})
                </TableCell>
                <TableCell className="whitespace-normal">
                  {tRetention(entry.processing.retentionPolicyKey)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <section className="flex flex-col gap-6">
        <h2>{t("rights.title")}</h2>
        <p className="text-muted-foreground">
          {t.rich("rights.body", {
            mail: (chunks) => (
              <a href={`mailto:${pub.publicEmail}`} className={LINK_CLASS}>
                {chunks}
              </a>
            ),
            cnil: (chunks) => (
              <a
                href="https://www.cnil.fr"
                target="_blank"
                rel="noopener noreferrer"
                className={LINK_CLASS}
              >
                {chunks}
              </a>
            ),
          })}
        </p>
      </section>

      {transfersOutsideEu.length > 0 ? (
        <section className="flex flex-col gap-6">
          <h2>{t("transfers.title")}</h2>
          <p className="text-muted-foreground">{t("transfers.intro")}</p>
          <ul className="flex flex-col gap-2">
            {transfersOutsideEu.map((entry) => (
              <li key={entry.processing.slug}>
                {t.rich("transfers.item", {
                  entity: entry.name,
                  role: tLegal(`processingKind.${entry.processing.kind}`),
                  destinations: groupByFramework(entry.processing.transfers)
                    .map(
                      ({ framework, countries }) =>
                        `${countries.map((code) => countryName(code, locale)).join(", ")} - ${tLegal(`outsideEuFramework.${framework}`)}`,
                    )
                    .join(t("transfers.groupSeparator")),
                  name: (chunks) => <span className="font-semibold">{chunks}</span>,
                })}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <MarkdownContent markdown={cookiesContent} />
        <OpenCookiePreferencesButton variant="outline" className="mt-4" />
      </section>
    </div>
  )
}
