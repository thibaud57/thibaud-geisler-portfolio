import type { ProducedSpecOut as AgentOsProducedSpec } from "@/generated/agent-os/types.gen"
import type { DevPullRequest } from "@/generated/prisma/client"
import { githubFileUrl } from "@/lib/dev/dev-projects"
import { isAwaitingMerge } from "@/lib/dev/pull-requests"
import { SUBPROJECT_REF_PATTERN } from "@/lib/dev/subproject-ref"
import type { DevProjectId } from "@/lib/ids"
import {
  DEV_CARD_TITLE_MAX_LENGTH,
  devCardInputSchema,
  type DevCardInput,
} from "@/lib/schemas/dev-card"
import { toSingleLine } from "@/lib/schemas/fields"

export interface ProducedSpec {
  /** La référence d'une carte, `<feature>/<NN>-<slug>`. */
  readonly subproject: string
  readonly slug: string
  readonly title: string | null
  readonly goal: string | null
  /** Numéros de sub-projects de la même feature. */
  readonly dependsOn: readonly string[]
  readonly specPath: string
  readonly planPath: string | null
}

/** `null` : la référence ne suit pas le format des cartes, qu'agent-os n'impose pas au slug. */
export function producedSpecOf(raw: AgentOsProducedSpec): ProducedSpec | null {
  const subproject = `${raw.feature_slug}/${raw.subproject}-${raw.slug}`
  if (!SUBPROJECT_REF_PATTERN.test(subproject)) return null

  return {
    subproject,
    slug: raw.slug,
    title: raw.title,
    goal: raw.goal,
    dependsOn: raw.depends_on,
    specPath: raw.spec_path,
    planPath: raw.plan_path,
  }
}

// Un caractère à cheval sur la borne part entier : `slice` seul en laisserait la moitié.
const cardTitleCut = (title: string): string =>
  title.slice(0, DEV_CARD_TITLE_MAX_LENGTH).replace(/\p{Surrogate}$/u, "")

/** La carte qu'une spec produite pose en « Backlog ». */
export function cardOf(spec: ProducedSpec, projectId: DevProjectId): DevCardInput {
  const dependencies =
    spec.dependsOn.length === 0 ? null : `Dépend de : ${spec.dependsOn.join(", ")}`

  // Un texte écrit par un agent passe par les règles de la saisie.
  return devCardInputSchema.parse({
    projectId,
    title: cardTitleCut(toSingleLine(spec.title ?? "") || spec.slug),
    type: "FEATURE",
    priority: "MOYENNE",
    status: "BACKLOG",
    subproject: spec.subproject,
    sentryIssue: "",
    notes: [spec.goal, dependencies].filter(Boolean).join("\n\n"),
  })
}

/** `taken` : les références que portent déjà les cartes du projet. */
export const specsWithoutCard = (
  specs: readonly ProducedSpec[],
  taken: ReadonlySet<string>,
): ProducedSpec[] => specs.filter(({ subproject }) => !taken.has(subproject))

type SpecPullRequest = Readonly<Pick<DevPullRequest, "repo" | "url" | "state">>

/**
 * Le fichier d'une spec (ou son plan) sur `develop`, sa pull request tant qu'il attend le merge, `null` sans dépôt.
 * Celui de la pull request prime : un projet déplacé vers un autre dépôt garde ses liens.
 */
export function specLinkOf(
  path: string,
  projectRepo: string | null,
  pullRequest: SpecPullRequest | null,
): string | null {
  if (pullRequest && isAwaitingMerge(pullRequest)) return pullRequest.url
  const repo = pullRequest?.repo ?? projectRepo
  return repo === null ? null : githubFileUrl(repo, path)
}
