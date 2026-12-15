import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import type { PersonId } from "@/lib/ids"

// Ce qui part avec une personne ou un de ses rôles : l'appelant le nomme dans sa réponse, la base l'a déjà supprimé.
export interface PersonRoleDeleted {
  readonly personId: PersonId
  readonly personRemoved: boolean
  readonly signalIds: readonly string[]
  readonly actionIds: readonly string[]
  readonly interviewIds: readonly string[]
}

export interface PersonCascade {
  readonly signalIds: readonly string[]
  readonly actionIds: readonly string[]
  readonly interviewIds: readonly string[]
}

// Les identifiants se lisent avant la suppression, sous le verrou de la personne : la cascade les emporte sans les rendre.
export async function readPersonCascade(
  tx: Prisma.TransactionClient,
  personId: PersonId,
): Promise<PersonCascade> {
  const person = await tx.person.findUniqueOrThrow({
    where: { id: personId },
    select: {
      signals: { select: { id: true } },
      prospectingActions: { select: { id: true } },
      interviews: { select: { id: true } },
    },
  })
  return {
    signalIds: person.signals.map((signal) => signal.id),
    actionIds: person.prospectingActions.map((action) => action.id),
    interviewIds: person.interviews.map((interview) => interview.id),
  }
}

// Actions et entretiens ne partent qu'avec la personne : un autre rôle les garde. `roleSignalIds` : les signaux que le rôle emporte même quand la personne reste.
export function personRoleDeleted(
  personId: PersonId,
  personRemoved: boolean,
  cascade: PersonCascade,
  roleSignalIds: readonly string[] = [],
): PersonRoleDeleted {
  return {
    personId,
    personRemoved,
    signalIds: personRemoved ? cascade.signalIds : [...roleSignalIds],
    actionIds: personRemoved ? cascade.actionIds : [],
    interviewIds: personRemoved ? cascade.interviewIds : [],
  }
}
