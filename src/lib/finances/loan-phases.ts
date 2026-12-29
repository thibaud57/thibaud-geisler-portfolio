import { DAY_MS } from "@/lib/date-time"
import { fail, ok, type DomainResult } from "@/server/result"

import type { LoanPhaseLine } from "./loans"

export type PhasePlanError = { code: "phase_overlap" } | { code: "open_phase_not_last" }

type Span = Pick<LoanPhaseLine, "startsOn" | "endsOn">

const endTime = (span: Span): number => span.endsOn?.getTime() ?? Infinity

const overlaps = (a: Span, b: Span): boolean =>
  a.startsOn.getTime() <= endTime(b) && b.startsOn.getTime() <= endTime(a)

const contains = (outer: Span, inner: Span): boolean =>
  outer.startsOn <= inner.startsOn && endTime(inner) <= endTime(outer)

const shiftDays = (day: Date, days: number): Date => new Date(day.getTime() + days * DAY_MS)

// Ce qui reste de la phase coupée, de part et d'autre de la nouvelle : une part vide n'existe pas.
function splitAround<P extends Span>(host: P, span: Span): P[] {
  const before =
    host.startsOn < span.startsOn ? [{ ...host, endsOn: shiftDays(span.startsOn, -1) }] : []
  const after =
    span.endsOn !== null && endTime(span) < endTime(host)
      ? [{ ...host, startsOn: shiftDays(span.endsOn, 1) }]
      : []
  return [...before, ...after]
}

// Décision du propriétaire : la phase qui commençait au lendemain de l'ancienne fin suit la nouvelle.
function shiftedFollower<P extends Span>(others: readonly P[], previous: Span, span: Span) {
  if (previous.endsOn === null || span.endsOn === null) return undefined
  const nextDay = shiftDays(previous.endsOn, 1).getTime()
  const from = others.find((phase) => phase.startsOn.getTime() === nextDay)
  return from && { from, to: { ...from, startsOn: shiftDays(span.endsOn, 1) } }
}

// `others` sans la phase modifiée, `previous` telle qu'enregistrée : `null` à la création, seule à couper la phase qui la contient.
export function planPhaseWrite<P extends Span>(
  others: readonly P[],
  span: Span,
  previous: Span | null,
): DomainResult<
  { host: P | undefined; parts: readonly P[]; shifted: P | undefined },
  PhasePlanError
> {
  const host =
    previous === null
      ? others.find((phase) => contains(phase, span) && !contains(span, phase))
      : undefined
  const follower = previous === null ? undefined : shiftedFollower(others, previous, span)
  const shifted = follower?.to
  // La suivante garde au moins un jour : dit avant la phase sans fin, qu'un début repoussé trop loin désignerait à tort.
  if (shifted && shifted.startsOn.getTime() > endTime(shifted)) {
    return fail({ code: "phase_overlap" })
  }
  const untouched = others.filter((phase) => phase !== host && phase !== follower?.from)
  const parts = host ? splitAround(host, span) : []
  const written: readonly Span[] = shifted ? [span, shifted] : [span]
  const resulting: readonly Span[] = [...untouched, ...parts, ...written]

  const isFollowed = (phase: Span) => resulting.some((other) => other.startsOn > phase.startsOn)
  if (resulting.some((phase) => phase.endsOn === null && isFollowed(phase))) {
    return fail({ code: "open_phase_not_last" })
  }
  if (untouched.some((phase) => written.some((other) => overlaps(phase, other)))) {
    return fail({ code: "phase_overlap" })
  }
  return ok({ host, parts, shifted })
}
