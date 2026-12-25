import { CircleCheck, CircleDashed, ClipboardList } from "lucide-react"

import type { FeatureOut, FeatureSection, RepoSpecOut } from "@/generated/agent-os/types.gen"
import type { DevCardStatus, DevPullRequestState } from "@/generated/prisma/client"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { openCardCount } from "@/lib/dev/dev-cards"
import { takesPullRequest } from "@/lib/dev/pull-requests"
import { parseSubprojectRef, subprojectRefOf } from "@/lib/dev/subproject-ref"
import type { IconComponent } from "@/lib/icons"
import type { DevCardId } from "@/lib/ids"
import { keysOf } from "@/lib/keys-of"
import { countOf } from "@/lib/text"
import { tintedIcons } from "@/lib/tinted-icon"

export type SubprojectState = "A_FAIRE" | "EN_COURS" | "LIVRE"
export type FeatureState = "A_CADRER" | "CADREE" | "EN_COURS" | "LIVREE"
export type Phase = "MVP" | "POST_MVP" | "SANS_FEATURE"

// Un même mot pour la table, son filtre et la fiche.
export const FEATURE_FIELD_LABELS = {
  feature: "Feature",
  state: "État",
  subprojects: "Sub-projects",
  next: "Prochain sub-project",
  cards: "Cartes",
} as const

export const SUBPROJECT_STATE_LABELS: Readonly<Record<SubprojectState, string>> = {
  A_FAIRE: "À faire",
  EN_COURS: "En cours",
  LIVRE: "Livré",
}

export const SUBPROJECT_STATE_ICONS: Readonly<Record<SubprojectState, IconComponent>> = tintedIcons(
  {
    A_FAIRE: [CircleDashed, "muted"],
    EN_COURS: [CircleDashed, "info"],
    LIVRE: [CircleCheck, "success"],
  },
)

export const FEATURE_STATE_LABELS: Readonly<Record<FeatureState, string>> = {
  A_CADRER: "À cadrer",
  CADREE: "Cadrée",
  EN_COURS: "En cours",
  LIVREE: "Livrée",
}

/** Dans l'ordre des options d'une facette, distinct de celui du tri. */
export const FEATURE_STATES: readonly FeatureState[] = keysOf(FEATURE_STATE_LABELS)

export const FEATURE_STATE_ICONS: Readonly<Record<FeatureState, IconComponent>> = tintedIcons({
  A_CADRER: [CircleDashed, "muted"],
  CADREE: [ClipboardList, "primary"],
  EN_COURS: [CircleDashed, "info"],
  LIVREE: [CircleCheck, "success"],
})

export const PHASE_LABELS: Readonly<Record<Phase, string>> = {
  MVP: "MVP",
  POST_MVP: "Post-MVP",
  SANS_FEATURE: "Specs sans feature",
}

/** Dans l'ordre d'affichage. */
const PHASES: readonly Phase[] = keysOf(PHASE_LABELS)

const PHASE_OF_SECTION: Readonly<Record<FeatureSection, Phase>> = {
  mvp: "MVP",
  post_mvp: "POST_MVP",
}

export const UNREAD_FEATURES_MESSAGE = "Features indisponibles pour le moment."

export interface FeatureSpec {
  /** La référence d'une carte, `<feature>/<NN>-<slug>`. */
  readonly subproject: string
  readonly number: string
  readonly title: string
  readonly delivered: boolean
  readonly specPath: string
  readonly planPath: string | null
}

/** Une feature de la BRAINSTORM, ou un dossier de specs qu'aucune ne nomme, avec ses specs comptées. */
export interface RepoFeature {
  readonly phase: Phase
  readonly number: number | null
  readonly title: string
  readonly slug: string
  /** La première des features de ce slug : son dossier de specs et ses cartes sont à elle. */
  readonly ownsSlug: boolean
  readonly specs: readonly FeatureSpec[]
}

export interface FeatureCard {
  readonly id: DevCardId
  readonly number: number
  readonly status: DevCardStatus
  readonly subproject: string | null
  readonly specPullRequestState: DevPullRequestState | null
}

type SubprojectCard = Readonly<Pick<FeatureCard, "id" | "number" | "status">>

export interface FeatureSubproject extends FeatureSpec {
  readonly state: SubprojectState
  readonly card: SubprojectCard | null
}

export interface FeatureProgress {
  readonly state: FeatureState
  readonly done: number
  readonly total: number
  /** Le libellé du sub-project en cours, sinon du premier à faire. */
  readonly next: string | null
  readonly openCards: number
  /** Son découpage attend le merge de sa pull request. */
  readonly splitPending: boolean
  readonly subprojects: readonly FeatureSubproject[]
}

export type TrackedFeature = RepoFeature & {
  readonly progress: FeatureProgress
  /** « À cadrer », sans découpage en attente, son dossier de specs à elle. */
  readonly splittable: boolean
}

const featureSpecOf = (spec: RepoSpecOut): FeatureSpec => ({
  subproject: subprojectRefOf(spec),
  number: spec.subproject,
  title: spec.title ?? spec.slug,
  delivered: spec.status === "implemented",
  specPath: spec.spec_path,
  planPath: spec.plan_path,
})

/** Les features dans l'ordre de la BRAINSTORM, puis les dossiers de specs sans feature. Une spec archivée ne compte pas. */
export function repoFeaturesOf(
  features: readonly FeatureOut[],
  specs: readonly RepoSpecOut[],
): RepoFeature[] {
  const folders = Map.groupBy(
    specs.filter(({ status }) => status !== "archived"),
    (spec) => spec.feature_slug,
  )
  const specsOf = (slug: string) => (folders.get(slug) ?? []).map(featureSpecOf)

  const named = features.map(({ section, number, title, slug }, index): RepoFeature => {
    // Deux features au même slug partagent un dossier : il revient à la première, jamais compté deux fois.
    const ownsSlug = features.findIndex((other) => other.slug === slug) === index
    return {
      phase: PHASE_OF_SECTION[section],
      number,
      title,
      slug,
      ownsSlug,
      specs: ownsSlug ? specsOf(slug) : [],
    }
  })
  const slugs = new Set(features.map(({ slug }) => slug))
  const unnamed = [...folders.keys()]
    .filter((slug) => !slugs.has(slug))
    .map((slug): RepoFeature => ({
      phase: "SANS_FEATURE",
      number: null,
      title: slug,
      slug,
      ownsSlug: true,
      specs: specsOf(slug),
    }))

  return [...named, ...unnamed]
}

const isDelivered = ({ specs }: RepoFeature): boolean =>
  specs.length > 0 && specs.every(({ delivered }) => delivered)

export const subprojectLabel = ({ number, title }: Pick<FeatureSpec, "number" | "title">): string =>
  joinParts(number, title)

// Le dépôt fait foi : une carte « Fait » ne livre pas un sub-project.
function subprojectOf(spec: FeatureSpec, cards: readonly FeatureCard[]): FeatureSubproject {
  const carriers = cards.filter(({ subproject }) => subproject === spec.subproject)
  // « En cours » ou « En revue » : les mêmes cartes que celles qui prennent une pull request.
  const underWay = carriers.find(({ status }) => takesPullRequest(status))
  const card = underWay ?? carriers[0]
  const pending = underWay === undefined ? "A_FAIRE" : "EN_COURS"

  return {
    ...spec,
    state: spec.delivered ? "LIVRE" : pending,
    card: card === undefined ? null : { id: card.id, number: card.number, status: card.status },
  }
}

function featureStateOf(subprojects: readonly FeatureSubproject[]): FeatureState {
  if (subprojects.length === 0) return "A_CADRER"
  if (subprojects.every(({ state }) => state === "LIVRE")) return "LIVREE"
  return subprojects.some(({ state }) => state !== "A_FAIRE") ? "EN_COURS" : "CADREE"
}

/** `cards` : celles du projet. Une feature tient les siennes par le slug de leur référence. */
export function featureProgress(
  feature: RepoFeature,
  cards: readonly FeatureCard[],
): FeatureProgress {
  const own = cards.filter(
    ({ subproject }) =>
      subproject !== null && parseSubprojectRef(subproject).featureSlug === feature.slug,
  )
  const subprojects = feature.specs.map((spec) => subprojectOf(spec, own))
  const next =
    subprojects.find(({ state }) => state === "EN_COURS") ??
    subprojects.find(({ state }) => state === "A_FAIRE")

  return {
    state: featureStateOf(subprojects),
    done: subprojects.filter(({ state }) => state === "LIVRE").length,
    total: subprojects.length,
    next: next === undefined ? null : subprojectLabel(next),
    openCards: openCardCount(own),
    splitPending:
      subprojects.length === 0 &&
      own.some(({ specPullRequestState }) => specPullRequestState === "OPEN"),
    subprojects,
  }
}

/**
 * Les features d'un dépôt avec leur avancement. La seconde de deux features au même slug n'a pas de cartes et ne se
 * découpe pas : sa session écrirait dans le dossier de la première.
 */
export const trackedFeaturesOf = (
  features: readonly RepoFeature[],
  cards: readonly FeatureCard[],
): readonly TrackedFeature[] =>
  features.map((feature) => {
    const progress = featureProgress(feature, feature.ownsSlug ? cards : [])
    const splittable = feature.ownsSlug && progress.state === "A_CADRER" && !progress.splitPending
    return { ...feature, progress, splittable }
  })

/** Le titre de la feature à découper : la première qui se découpe, `null` pour une nouvelle. */
export const splitTargetOf = (features: readonly TrackedFeature[]): string | null =>
  features.find(({ splittable }) => splittable)?.title ?? null

export interface PhaseProgress {
  readonly phase: Phase
  readonly done: number
  readonly total: number
}

/** Les phases qui ont des features, chacune comptée seule. */
export const phaseProgress = (features: readonly RepoFeature[]): readonly PhaseProgress[] =>
  PHASES.flatMap((phase) => {
    const inPhase = features.filter((feature) => feature.phase === phase)
    return inPhase.length === 0
      ? []
      : [{ phase, done: inPhase.filter(isDelivered).length, total: inPhase.length }]
  })

/** Les phases de la BRAINSTORM qui ont des features : celles qu'un anneau dessine. */
export const ringPhases = (phases: readonly PhaseProgress[]): readonly PhaseProgress[] =>
  phases.filter(({ phase }) => phase !== "SANS_FEATURE")

/** La part livrée de ces phases réunies, `null` sans aucune. */
export function deliveredShare(phases: readonly PhaseProgress[]): number | null {
  const rings = ringPhases(phases)
  const total = rings.reduce((sum, phase) => sum + phase.total, 0)
  return total === 0 ? null : rings.reduce((sum, phase) => sum + phase.done, 0) / total
}

/** La première en cours, sinon la première cadrée. */
export function currentFeature<T extends { readonly progress: Pick<FeatureProgress, "state"> }>(
  features: readonly T[],
): T | null {
  const firstIn = (wanted: FeatureState) =>
    features.find(({ progress }) => progress.state === wanted)
  return firstIn("EN_COURS") ?? firstIn("CADREE") ?? null
}

const FEATURE_STATE_RANK: Readonly<Record<FeatureState, number>> = {
  EN_COURS: 0,
  CADREE: 1,
  A_CADRER: 2,
  LIVREE: 3,
}

interface SortableFeature {
  readonly number: number | null
  readonly progress: Pick<FeatureProgress, "state">
}

export function compareFeatures(a: SortableFeature, b: SortableFeature): number {
  return (
    FEATURE_STATE_RANK[a.progress.state] - FEATURE_STATE_RANK[b.progress.state] ||
    (a.number ?? 0) - (b.number ?? 0)
  )
}

export const compareFeaturesByPhase = (
  a: SortableFeature & Pick<RepoFeature, "phase">,
  b: SortableFeature & Pick<RepoFeature, "phase">,
): number => PHASES.indexOf(a.phase) - PHASES.indexOf(b.phase) || compareFeatures(a, b)

type Count = Readonly<Pick<PhaseProgress, "done" | "total">>

export const phaseCountLabel = ({ done, total }: Count): string =>
  `${done} sur ${countOf(total, "livrée")}`

export const phaseRingLabel = ({ phase, ...count }: PhaseProgress): string =>
  `${PHASE_LABELS[phase]} : ${phaseCountLabel(count)}`

export const subprojectsRingLabel = ({ done, total }: Count): string =>
  `Sub-projects livrés : ${done} sur ${total}`

/** « 1 sur 2 sub-projects livrés », « Cadrée, 4 sub-projects à lancer ». */
export function featureHint({
  state,
  done,
  total,
}: Pick<FeatureProgress, "state" | "done" | "total">): string {
  const subprojects = countOf(total, "sub-project")
  if (state === "CADREE") return `Cadrée, ${subprojects} à lancer`
  return `${done} sur ${subprojects} ${total > 1 ? "livrés" : "livré"}`
}
