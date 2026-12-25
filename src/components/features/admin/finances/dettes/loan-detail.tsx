import { headerBadge, type DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { textSection } from "@/components/features/admin/detail/detail-sections"
import { enumBadge } from "@/components/features/admin/display/badges"
import { CompanyLink } from "@/components/features/admin/display/record-links"
import { LoanBalancesBlock } from "@/components/features/admin/finances/dettes/LoanBalancesBlock"
import { LoanDocumentsBlock } from "@/components/features/admin/finances/dettes/LoanDocumentsBlock"
import { LoanPhasesBlock } from "@/components/features/admin/finances/dettes/LoanPhasesBlock"
import { formatEuroCents, formatExactEuros, formatWholeEuros } from "@/lib/currency"
import { formatDateOnly, formatShortMonthYear } from "@/lib/date-time"
import { assertNever } from "@/lib/assert-never"
import { loanEnd, type LoanEnd } from "@/lib/finances/loan-projection"
import {
  currentPhase,
  formatLoanRate,
  formatRepaidShare,
  latestBalance,
  LOAN_COUNTERPARTY_LABELS,
  LOAN_DIRECTION_SUBTITLES,
  LOAN_FIELD_LABELS as LABELS,
  LOAN_KIND_ICONS,
  LOAN_KIND_LABELS,
  LOAN_NO_INTEREST_LABEL,
  LOAN_STATUS_ICONS,
  LOAN_STATUS_LABELS,
  LOAN_UNKNOWN_END_LABEL,
  loanStatus,
  nextLoanChargeOn,
  repaidShare,
  shownPaymentCents,
  shownRateBp,
} from "@/lib/finances/loans"
import type { AdminLoan } from "@/server/queries/finances"

interface Handlers {
  onEdit: () => void
  onAddPhase: () => void
  onEditPhase: (phase: AdminLoan["phases"][number]) => void
  onDeposit: () => void
}

// Soldé, la fin est le jour du relevé à zéro ; à venir, seul son mois se promet.
function endText(end: LoanEnd): string {
  switch (end.kind) {
    case "repaid":
      return formatDateOnly(end.on)
    case "computed":
      return formatShortMonthYear(end.on)
    case "unknown":
      return LOAN_UNKNOWN_END_LABEL
    default:
      return assertNever(end)
  }
}

function monthlyText(loan: AdminLoan, today: Date): string | null {
  const paymentCents = shownPaymentCents(loan, today)
  if (paymentCents === null) return null
  const amount = formatEuroCents(paymentCents)
  const insuranceCents = currentPhase(loan, today)?.insuranceCents
  return insuranceCents ? `${amount}, dont ${formatExactEuros(insuranceCents)} d'assurance` : amount
}

function rateText(loan: AdminLoan, today: Date): string | null {
  const rateBp = shownRateBp(loan.phases, today)
  if (rateBp === null) return null
  return rateBp ? formatLoanRate(rateBp) : LOAN_NO_INTEREST_LABEL
}

export function buildLoanDetail(
  loan: AdminLoan,
  today: Date,
  { onEdit, onAddPhase, onEditPhase, onDeposit }: Handlers,
): DetailContent {
  const { company } = loan
  const balance = latestBalance(loan)

  return {
    title: loan.name,
    subtitle: LOAN_DIRECTION_SUBTITLES[loan.direction],
    badges: [headerBadge(loanStatus(loan, today), LOAN_STATUS_LABELS, LOAN_STATUS_ICONS)],
    sections: [
      {
        rows: [
          { label: LABELS.kind, value: enumBadge(loan.kind, LOAN_KIND_LABELS, LOAN_KIND_ICONS) },
          {
            label: LOAN_COUNTERPARTY_LABELS[loan.direction],
            value: company ? <CompanyLink company={company} /> : loan.counterpartyName,
          },
          { label: LABELS.capital, value: formatWholeEuros(loan.capitalCents) },
          { label: LABELS.rateColumn, value: rateText(loan, today) },
          {
            label: LABELS.balance,
            value: `${formatEuroCents(balance.balanceCents)} au ${formatDateOnly(balance.on)}`,
          },
          { label: LABELS.repaid, value: formatRepaidShare(repaidShare(loan)) },
          { label: LABELS.payment, value: monthlyText(loan, today) },
          { label: LABELS.nextCharge, value: formatDateOnly(nextLoanChargeOn(loan, today)) },
          { label: LABELS.startedOn, value: formatDateOnly(loan.startedOn) },
          { label: LABELS.end, value: endText(loanEnd(loan)) },
        ],
      },
      textSection(LABELS.notes, loan.notes),
      // La clé renouvelle les saisies des blocs d'un prêt à l'autre.
      {
        block: (
          <LoanPhasesBlock
            key={loan.id}
            loan={loan}
            today={today}
            onAdd={onAddPhase}
            onEdit={onEditPhase}
          />
        ),
      },
      { block: <LoanBalancesBlock key={loan.id} loan={loan} today={today} /> },
      { block: <LoanDocumentsBlock key={loan.id} loan={loan} onDeposit={onDeposit} /> },
    ],
    onEdit,
  }
}
