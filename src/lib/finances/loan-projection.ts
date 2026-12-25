import {
  latestBalance,
  LOAN_HORIZON_MONTHS,
  phaseOn,
  type LoanBalanceLine,
  type LoanLine,
  type LoanPhaseLine,
} from "./loans"
import { chargeDatesFrom } from "./monthly-dates"

type ProjectedLoan = Pick<LoanLine, "chargeDay" | "phases" | "balances">

export type LoanEnd =
  | { readonly kind: "repaid"; readonly on: Date }
  | { readonly kind: "computed"; readonly on: Date }
  | { readonly kind: "unknown" }

function chargeDaysAfter(day: Date, chargeDay: number): readonly Date[] {
  // Un mois de plus : celui du relevé peut avoir son échéance déjà passée.
  return chargeDatesFrom(day, chargeDay, LOAN_HORIZON_MONTHS + 1)
    .filter((charge) => charge > day)
    .slice(0, LOAN_HORIZON_MONTHS)
}

// Différé et suspension laissent le restant dû en l'état : le relevé suivant corrige ce que le prêteur y ajoute.
function balanceAfterCharge(balanceCents: number, phase: LoanPhaseLine | null): number {
  const next =
    phase?.nature === "AMORTISSEMENT"
      ? balanceCents + Math.round((balanceCents * phase.rateBp) / 120000) - phase.paymentCents
      : balanceCents
  // Sous 1 €, un reliquat d'arrondi ne vaut pas une échéance.
  return next < 100 ? 0 : next
}

// Le dernier relevé, puis le restant dû après chaque échéance jusqu'au solde.
export function projectLoan(loan: ProjectedLoan): readonly LoanBalanceLine[] {
  const latest = latestBalance(loan)
  // Mutation locale : recopier la suite à chacune des 480 échéances coûterait son carré.
  const points = [latest]
  let { balanceCents } = latest
  for (const on of chargeDaysAfter(latest.on, loan.chargeDay)) {
    if (balanceCents === 0) break
    balanceCents = balanceAfterCharge(balanceCents, phaseOn(loan.phases, on))
    points.push({ on, balanceCents })
  }
  return points
}

export function loanEnd(loan: ProjectedLoan): LoanEnd {
  const points = projectLoan(loan)
  const settled = points.find((point) => point.balanceCents === 0)
  if (!settled) return { kind: "unknown" }
  // Soldé dès le premier point : c'est le prêteur qui le dit, pas le calcul.
  return { kind: settled === points[0] ? "repaid" : "computed", on: settled.on }
}

export function balanceAt(
  loan: ProjectedLoan & Pick<LoanLine, "capitalCents" | "startedOn">,
  day: Date,
): number {
  const known = day >= latestBalance(loan).on ? projectLoan(loan) : loan.balances
  const past = known.filter((point) => point.on <= day)
  if (past.length > 0) return latestBalance({ balances: past }).balanceCents
  return loan.startedOn <= day ? loan.capitalCents : 0
}
