import type { Metadata, ResolvingMetadata } from "next"
import { cacheLife, io } from "next/cache"
import type { Locale } from "next-intl"
import { getTranslations } from "next-intl/server"
import { Suspense } from "react"

import { AboutHero } from "@/components/features/public/about/AboutHero"
import { NumberTickerStats } from "@/components/features/public/about/NumberTickerStats"
import { TechStackBadges } from "@/components/features/public/about/TechStackBadges"
import { PageShell } from "@/components/layout/public/PageShell"
import { JsonLd } from "@/components/seo/json-ld"
import { LabeledText } from "@/components/ui/labeled-text"
import { MotionItem } from "@/components/ui/motion-item"
import { StackedSkeleton } from "@/components/ui/stacked-skeleton"
import { EXPERTISE } from "@/config/expertise"
import { contactEmail, socialSameAs } from "@/config/social-links"
import { setupLocalePage } from "@/i18n/locale-guard"
import { buildAssetUrl, FIXED_ASSETS } from "@/lib/assets"
import { isVatLiable } from "@/lib/legal/vat-status"
import { indexable } from "@/config/indexing"
import { buildPageMetadata, resolveParentOgImages, setupLocaleMetadata, siteUrl } from "@/lib/seo"
import { buildProfilePagePerson, type ProfilePagePersonInput } from "@/lib/seo/json-ld"
import {
  countClientsSupported,
  countMissionsDelivered,
  findAllTags,
  getYearsOfExperience,
} from "@/server/queries/about"
import { getPublisher } from "@/server/queries/legal"

export async function generateMetadata(
  { params }: PageProps<"/[locale]/a-propos">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const [{ locale, t }, parentImages] = await Promise.all([
    setupLocaleMetadata(params),
    resolveParentOgImages(parent),
  ])
  return buildPageMetadata({
    locale,
    path: "/a-propos",
    title: t("aboutTitle"),
    description: t("aboutDescription"),
    siteName: t("siteTitle"),
    indexable,
    ogType: "website",
    parentOpenGraphImages: parentImages.og,
    parentTwitterImages: parentImages.twitter,
  })
}

export default async function AProposPage({ params }: PageProps<"/[locale]/a-propos">) {
  const { locale } = await setupLocalePage(params)
  const t = await getTranslations("AboutPage")

  return (
    <PageShell>
      <AboutHero locale={locale}>
        <div className="mt-2 flex flex-col gap-4">
          <p className="text-base leading-relaxed">
            <LabeledText text={t("bio.intro")} />
          </p>
          <p className="text-base leading-relaxed">
            <LabeledText text={t("bio.positioning")} />
          </p>
          <p className="text-base leading-relaxed">
            <LabeledText text={t("bio.approach")} />
          </p>
        </div>
      </AboutHero>

      <blockquote className="mx-auto max-w-4xl text-center">
        <p className="text-2xl leading-relaxed text-muted-foreground italic sm:text-3xl">
          <span aria-hidden className="text-primary">
            «&nbsp;
          </span>
          {t("transition")}
          <span aria-hidden className="text-primary">
            &nbsp;»
          </span>
        </p>
      </blockquote>

      <MotionItem>
        <section className="border-y border-border py-16 sm:py-20 lg:py-24">
          <Suspense fallback={<StackedSkeleton heights={["h-[308px] sm:h-[88px]"]} />}>
            <StatsAsync />
          </Suspense>
        </section>
      </MotionItem>

      <section className="flex flex-col gap-6">
        <h2>{t("stack.title")}</h2>
        <Suspense fallback={<StackedSkeleton heights={["h-[1196px] md:h-[512px]"]} />}>
          <StackAsync locale={locale} />
        </Suspense>
      </section>

      <Suspense fallback={null}>
        <ProfileJsonLdAsync locale={locale} />
      </Suspense>
    </PageShell>
  )
}

async function ProfileJsonLdAsync({ locale }: { locale: Locale }) {
  await io()
  const [tMeta, tAbout, publisher] = await Promise.all([
    getTranslations("Metadata"),
    getTranslations("AboutPage"),
    getPublisher(),
  ])

  const profileJsonLd = await getCachedProfileJsonLd({
    locale,
    siteUrl,
    name: "Thibaud Geisler",
    jobTitle: tMeta("jobTitle"),
    // La bio, pas la meta description de la page : Person.description décrit la personne.
    description: tAbout("bio.intro"),
    email: contactEmail,
    image: `${siteUrl}${buildAssetUrl(FIXED_ASSETS.portrait)}`,
    sameAs: socialSameAs,
    expertise: EXPERTISE,
    legal:
      publisher?.siret && publisher.address
        ? {
            siret: publisher.siret,
            address: publisher.address,
            ...(isVatLiable(publisher.publisher, new Date()) && publisher.vatNumber
              ? { vatId: publisher.vatNumber }
              : {}),
          }
        : undefined,
  })

  return <JsonLd data={profileJsonLd} />
}

// eslint-disable-next-line @typescript-eslint/require-await -- "use cache" impose async même sans await interne (cf. doc Next.js)
async function getCachedProfileJsonLd(input: Omit<ProfilePagePersonInput, "dateModified">) {
  "use cache"
  cacheLife("days")
  return buildProfilePagePerson({ ...input, dateModified: new Date() })
}

async function StatsAsync() {
  await io()
  const [t, years, missions, clients] = await Promise.all([
    getTranslations("AboutPage.stats"),
    getYearsOfExperience(),
    countMissionsDelivered(),
    countClientsSupported(),
  ])
  const stats = [
    { slug: "years", value: years, label: t("years.label") },
    { slug: "clients", value: clients, label: t("clients.label") },
    { slug: "missions", value: missions, label: t("missions.label") },
  ]
  return <NumberTickerStats stats={stats} />
}

async function StackAsync({ locale }: { locale: Locale }) {
  await io()
  const tags = await findAllTags(locale)
  return <TechStackBadges tags={tags} />
}
