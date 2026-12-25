import "server-only"

import type { DevSpecSessionType, Prisma } from "@/generated/prisma/client"
import {
  cardOf,
  producedSpecOf,
  specsWithoutCard,
  type ProducedSpec,
} from "@/lib/dev/produced-specs"
import { featureSlugOf } from "@/lib/dev/spec-sessions"
import { devProjectIdSchema } from "@/lib/ids"
import { logger } from "@/lib/logger"
import type { AgentOsRun } from "@/server/agent-os/client"

import { createDevCardIn } from "./dev-cards"
import { pullRequestFactOf, readySpecCardsIn, recordPullRequestIn } from "./pull-requests"

export interface SettledSession {
  readonly id: string
  readonly projectId: string
  /** Carte d'où part une spec rapide. */
  readonly cardId: string | null
  readonly type: DevSpecSessionType
}

// agent-os ne rend pas la branche d'une session : celle-ci ne sert qu'à créer la ligne, le webhook écrit la vraie.
function documentsBranchOf(request: AgentOsRun["request"]): string | null {
  const branchOf = (...parts: readonly string[]) => `docs/${parts.filter(Boolean).join("-")}`
  if (request.type === "document") {
    return branchOf(request.document, featureSlugOf(request.feature))
  }
  if (request.type === "specs") return branchOf("specs", featureSlugOf(request.feature))
  return request.type === "quick_spec" ? branchOf("quick-spec", request.slug) : null
}

async function linkPullRequestIn(
  tx: Prisma.TransactionClient,
  { id, projectId }: SettledSession,
  run: AgentOsRun,
): Promise<void> {
  const branch = documentsBranchOf(run.request)
  const fact = branch === null ? null : pullRequestFactOf(run, branch)
  if (fact === null) return

  // Le dépôt du run, même quitté depuis : la session garde ses liens. La branche `documents` ne rattache aucune
  // carte, rien n'est écrit chez le projet qui suivrait ce dépôt.
  const project = { id: projectId, repo: fact.repo }
  const { pullRequestId } = await recordPullRequestIn(tx, project, fact, "run")
  if (pullRequestId === null) return
  await tx.devSpecSession.update({ where: { id }, data: { pullRequestId } })
}

function producedSpecsOf(sessionId: string, run: AgentOsRun): ProducedSpec[] {
  const specs = (run.produced_specs ?? []).flatMap((raw) => {
    const spec = producedSpecOf(raw)
    // Sans son slug ni son titre : un texte d'agent ne se journalise pas.
    if (spec === null) {
      logger.warn({ event: "dev_spec_session:spec_discarded", id: sessionId, runId: run.id })
    }
    return spec ?? []
  })
  return [...new Map(specs.map((spec) => [spec.subproject, spec])).values()]
}

// Sous le verrou du projet, que prennent aussi les écritures d'une carte.
async function placeSpecCardsIn(
  tx: Prisma.TransactionClient,
  session: SettledSession,
  run: AgentOsRun,
): Promise<void> {
  const specs = producedSpecsOf(session.id, run)
  if (specs.length === 0) return

  const projectId = devProjectIdSchema.parse(session.projectId)
  const written = { projectId, subproject: { in: specs.map(({ subproject }) => subproject) } }
  const holders = await tx.devCard.findMany({ where: written, select: { subproject: true } })
  const taken = new Set(holders.flatMap(({ subproject }) => subproject ?? []))
  const missing = specsWithoutCard(specs, taken)

  // La carte qui a demandé la spec la reçoit, sauf supprimée, partie ailleurs ou déjà pourvue.
  const [first] = missing
  const claimed =
    session.cardId !== null && first !== undefined
      ? await tx.devCard.updateMany({
          where: { id: session.cardId, projectId, subproject: null },
          data: { subproject: first.subproject },
        })
      : null
  for (const spec of claimed?.count ? missing.slice(1) : missing) {
    const created = await createDevCardIn(tx, cardOf(spec, projectId), "ADMIN")
    if (!created.ok) throw new Error(`Spec card refused: ${created.error.code}`)
  }

  await tx.devCard.updateMany({
    // Sans écriture inutile : `updatedAt` est la version du formulaire.
    where: { ...written, OR: [{ specSessionId: null }, { specSessionId: { not: session.id } }] },
    data: { specSessionId: session.id },
  })
  // Un merge lu avant la fin du run : ces specs sont déjà sur `develop`.
  await readySpecCardsIn(tx, { ...written, specSession: { pullRequest: { state: "MERGED" } } })
}

/**
 * Pose le résultat d'un tour terminé, dans la transaction qui l'a passé à « Terminé » : sa pull request, puis les
 * cartes de ses specs. L'appelant tient le verrou du projet puis celui de la session.
 */
export async function settleSpecSession(
  tx: Prisma.TransactionClient,
  session: SettledSession,
  run: AgentOsRun,
): Promise<void> {
  await linkPullRequestIn(tx, session, run)
  if (session.type !== "DOCUMENT") await placeSpecCardsIn(tx, session, run)
}
