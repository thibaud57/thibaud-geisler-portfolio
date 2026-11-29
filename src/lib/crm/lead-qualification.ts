import type { LeadOrigin } from "@/generated/prisma/client"

export const QUALIFICATION_FIELDS = [
  "budgetPoints",
  "needPoints",
  "authorityPoints",
  "fitPoints",
] as const

export type QualificationField = (typeof QUALIFICATION_FIELDS)[number]

// `null` vaut « Non renseigné », distinct du palier 0.
export type QualificationPoints = Readonly<Record<QualificationField, number | null>>

export const QUALIFICATION_MAX: Readonly<Record<QualificationField, 2 | 3>> = {
  budgetPoints: 3,
  needPoints: 3,
  authorityPoints: 2,
  fitPoints: 2,
}

// Sans origine choisie, la maquette montre la grille Outbound.
export const DEFAULT_GRID_ORIGIN = "OUTBOUND" satisfies LeadOrigin

export const EMPTY_QUALIFICATION: QualificationPoints = {
  budgetPoints: null,
  needPoints: null,
  authorityPoints: null,
  fitPoints: null,
}

// `tiers[n]` : libellé du palier à n points.
export interface QualificationPillar {
  readonly label: string
  readonly tiers: readonly string[]
}

// Textes de `QUALIF` (maquette), sans montant : les seuils chiffrés restent dans les guides des skills.
export const LEAD_QUALIFICATION_GRID: Readonly<
  Record<LeadOrigin, Readonly<Record<QualificationField, QualificationPillar>>>
> = {
  INBOUND: {
    budgetPoints: {
      label: "Budget",
      tiers: [
        "TJM inconnu",
        "TJM sous la cible, full remote",
        "TJM proche de la cible",
        "TJM au niveau de la cible",
      ],
    },
    needPoints: {
      label: "Besoin",
      tiers: ["Pas de brief", "Brief minimal", "Brief partiel", "Brief complet"],
    },
    authorityPoints: {
      label: "Autorité ou relation",
      tiers: [
        "Sans accès au décideur",
        "Intermédiaire avec accès au décideur",
        "Décideur, ex-client ou recommandation",
      ],
    },
    fitPoints: {
      label: "Fit technique et sectoriel",
      tiers: ["Un critère ou moins", "Deux critères sur trois", "Trois critères sur trois"],
    },
  },
  OUTBOUND: {
    budgetPoints: {
      label: "Capacité à payer",
      tiers: [
        "Pas d'info exploitable",
        "Startup early, signal flou",
        "PME tech rentable",
        "Grand compte ou boîte établie",
      ],
    },
    needPoints: {
      label: "Force du signal",
      tiers: [
        "Aucun signal d'activité",
        "Post ou présence en conf",
        "Offre CDI, levée ou expansion",
        "Offre de mission récente",
      ],
    },
    authorityPoints: {
      label: "Accessibilité du décideur",
      tiers: ["Décideur enfoui", "Intermédiaire warm", "Décideur joignable directement"],
    },
    fitPoints: {
      label: "Angle différenciant",
      tiers: [
        "Pas d'angle clair",
        "Angle valide mais générique",
        "Narrative claire et actionnable",
      ],
    },
  },
}

export function pointsOf(row: QualificationPoints): QualificationPoints {
  return {
    budgetPoints: row.budgetPoints,
    needPoints: row.needPoints,
    authorityPoints: row.authorityPoints,
    fitPoints: row.fitPoints,
  }
}

export function qualificationScore(points: QualificationPoints): number | null {
  const filled = QUALIFICATION_FIELDS.flatMap((field) => {
    const value = points[field]
    return value === null ? [] : [value]
  })
  return filled.length === 0 ? null : filled.reduce((sum, value) => sum + value, 0)
}

export interface QualificationState {
  readonly origin: LeadOrigin
  readonly points: QualificationPoints
  readonly score: number | null
}

// Un score sans point (lead noté avant les critères, ou repris de Notion) reste tel quel jusqu'à la première qualification par critères.
export function resolveQualification(
  current: QualificationState,
  patch: { origin?: LeadOrigin; points: Partial<QualificationPoints> },
): { points: QualificationPoints; score: number | null } {
  // Les paliers n'ont plus le même sens d'une origine à l'autre : seuls les points fournis par l'écriture survivent.
  const originChanged = patch.origin !== undefined && patch.origin !== current.origin
  // Une clé à `undefined` (champ absent d'un patch partiel) ne doit pas écraser le point courant.
  const given: Partial<QualificationPoints> = Object.fromEntries(
    QUALIFICATION_FIELDS.flatMap((field) => {
      const value = patch.points[field]
      return value === undefined ? [] : [[field, value]]
    }),
  )
  const points: QualificationPoints = {
    ...(originChanged ? EMPTY_QUALIFICATION : current.points),
    ...given,
  }
  const score = qualificationScore(points)
  return {
    points,
    score: score ?? (qualificationScore(current.points) === null ? current.score : null),
  }
}

export function tierLabel(origin: LeadOrigin, field: QualificationField, points: number): string {
  const label = LEAD_QUALIFICATION_GRID[origin][field].tiers[points]
  if (label === undefined) {
    throw new RangeError(`No tier at ${points} points for ${field} (${origin})`)
  }
  return `${label} · ${points} ${points > 1 ? "pts" : "pt"}`
}

export function qualificationRows(
  origin: LeadOrigin,
  points: QualificationPoints,
): readonly { label: string; value: string | null }[] {
  return QUALIFICATION_FIELDS.map((field) => {
    const value = points[field]
    return {
      label: LEAD_QUALIFICATION_GRID[origin][field].label,
      value: value === null ? null : tierLabel(origin, field, value),
    }
  })
}

export function formatLeadScore(score: number | null): string | null {
  return score === null ? null : `${score} / 10`
}
