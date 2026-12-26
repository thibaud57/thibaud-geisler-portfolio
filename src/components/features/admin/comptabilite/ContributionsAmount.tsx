import Link from "next/link"

import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"
import { WarningLabel } from "@/components/features/admin/display/WarningLabel"
import { ADMIN_COMPANIES_PATH } from "@/lib/admin/routes"
import { WITH_ACRE_LABELS, type DatedRate } from "@/lib/comptabilite/accounting-rates"
import { formatBasisPoints } from "@/lib/currency"
import type { CompanyId } from "@/lib/ids"

interface Props {
  amount: string | null
  rate: Pick<DatedRate, "contributionRateBp" | "withAcre"> | null
  publisherCompanyId: CompanyId | null
}

// Le taux se saisit sur la fiche de l'entreprise de l'éditeur.
function MissingRate({ publisherCompanyId }: Pick<Props, "publisherCompanyId">) {
  const label = <WarningLabel>Taux manquant</WarningLabel>
  return publisherCompanyId ? (
    <Link
      href={`${ADMIN_COMPANIES_PATH}/${publisherCompanyId}`}
      prefetch={false}
      className="text-warning underline-offset-4 hover:underline"
    >
      {label}
    </Link>
  ) : (
    label
  )
}

export function ContributionsAmount({ amount, rate, publisherCompanyId }: Props) {
  if (amount === null || rate === null) {
    return <MissingRate publisherCompanyId={publisherCompanyId} />
  }
  const percent = formatBasisPoints(rate.contributionRateBp)
  const applied = rate.withAcre ? `${percent}, ${WITH_ACRE_LABELS.true}` : percent
  return (
    <FocusableTooltip label={applied} name={`${amount}, ${applied}`} className="rounded-sm">
      {amount}
    </FocusableTooltip>
  )
}
