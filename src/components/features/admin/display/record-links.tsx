import type { ComponentProps, ReactNode } from "react"
import Link from "next/link"
import type { LinkedBadge } from "@/components/features/admin/display/BadgeList"
import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { Badge } from "@/components/ui/badge"
import { detailHref } from "@/lib/admin/detail-links"
import { ADMIN_COMPANIES_PATH } from "@/lib/admin/routes"
import { personDetailHref } from "@/lib/crm/person-links"
import { OPTED_OUT_LABEL, personDisplayName } from "@/lib/crm/persons"
import { RECORD_LINK_CLASS } from "@/lib/typography"
import { cn } from "@/lib/utils"

interface CompanyRef {
  id: string
  name: string
  logoFilename: string | null
}

// Fonction et non composant, comme `truncatedCell` : DataTable ne pose EmptyValue que sur un null reçu.
export function companyCell(row: { company: CompanyRef | null }) {
  return row.company ? <CompanyLink company={row.company} /> : null
}

// Un seul lien, en couleur du texte : le vert reste aux liens qui sortent de l'admin. Sans fiche à
// ouvrir, la référence reste en texte simple.
export function RecordLink({
  href,
  leading,
  children,
}: {
  href: ComponentProps<typeof Link>["href"] | null
  leading?: ReactNode
  children: string
}) {
  const content = (
    <>
      {leading}
      <TruncateTooltip
        className={cn("min-w-0", href && "underline-offset-4 group-hover:underline")}
      >
        {children}
      </TruncateTooltip>
    </>
  )
  const className = "group inline-flex max-w-full min-w-0 items-center gap-2"
  return href ? (
    <Link href={href} prefetch={false} className={className}>
      {content}
    </Link>
  ) : (
    <span className={className}>{content}</span>
  )
}

// Fonction, comme `companyCell` : sans lien, DataTable pose EmptyValue.
export function recordLinksCell(links: readonly LinkedBadge[]) {
  return links.length === 0 ? null : (
    <span className="flex min-w-0 flex-col items-start gap-1">
      {links.map(({ key, href, label }) => (
        <RecordLink key={key} href={href}>
          {label}
        </RecordLink>
      ))}
    </span>
  )
}

function companyHref(id: string) {
  return detailHref(ADMIN_COMPANIES_PATH, id)
}

// La même allure pour une fiche qui n'a pas d'adresse et s'ouvre sur place.
export function InlineRecordButton({
  onClick,
  children,
}: {
  onClick: () => void
  children: string
}) {
  return (
    <button type="button" onClick={onClick} className={cn("text-left", RECORD_LINK_CLASS)}>
      {children}
    </button>
  )
}

// Sans TruncateTooltip : la ligne de StackedCell tronque déjà. Sans prefetch : une page de liste en porte des dizaines.
export function InlineRecordLink({
  href,
  className,
  children,
}: {
  href: ComponentProps<typeof Link>["href"] | null
  /** Là où le survol seul ne dirait pas que c'est un lien. */
  className?: string
  children: string
}) {
  return href ? (
    <Link href={href} prefetch={false} className={cn(RECORD_LINK_CLASS, className)}>
      {children}
    </Link>
  ) : (
    children
  )
}

export function inlineCompanyLink(company: Pick<CompanyRef, "id" | "name"> | null) {
  return company ? (
    <InlineRecordLink href={companyHref(company.id)}>{company.name}</InlineRecordLink>
  ) : null
}

export function companyBadges(
  companies: readonly Pick<CompanyRef, "id" | "name">[],
): LinkedBadge[] {
  return companies.map((company) => ({
    key: company.id,
    label: company.name,
    href: companyHref(company.id),
  }))
}

export function personBadges(
  persons: readonly (Parameters<typeof personDetailHref>[0] &
    Parameters<typeof personDisplayName>[0])[],
): LinkedBadge[] {
  return persons.map((person) => ({
    key: person.id,
    label: personDisplayName(person),
    href: personDetailHref(person),
  }))
}

export function CompanyLink({ company }: { company: CompanyRef }) {
  return (
    <RecordLink
      href={companyHref(company.id)}
      leading={<CompanyLogoTile logoFilename={company.logoFilename} size="sm" />}
    >
      {company.name}
    </RecordLink>
  )
}

interface PersonRef {
  name: string | null
  email: string | null
  linkedinUrl: string | null
  company?: { logoFilename: string | null } | null
}

export function PersonRecordLink({
  person,
  href,
}: {
  person: PersonRef
  href: ComponentProps<typeof RecordLink>["href"]
}) {
  return (
    <RecordLink
      href={href}
      leading={
        person.company ? (
          <CompanyLogoTile logoFilename={person.company.logoFilename} size="sm" />
        ) : null
      }
    >
      {personDisplayName(person)}
    </RecordLink>
  )
}

// Une personne peut avoir perdu ses rôles Lead et Contact : sans fiche à ouvrir, son nom reste en texte simple.
export function PersonLink({
  person,
}: {
  person: PersonRef & {
    id: string
    lead: object | null
    contact: object | null
    optedOutAt?: Date | null
  }
}) {
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-2">
      <PersonRecordLink person={person} href={personDetailHref(person)} />
      {person.optedOutAt ? <Badge variant="outline">{OPTED_OUT_LABEL}</Badge> : null}
    </span>
  )
}
