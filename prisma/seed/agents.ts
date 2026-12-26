// Jobs du CRM et conversations de l'assistant, tous réglés : agent-os ne connaît aucun de ces runs
import type { Prisma } from "@/generated/prisma/client"

import type { SeedDates } from "./dates"
import { id, type WithId } from "./ids"

function jobRuns({
  at,
  day,
  friday,
}: SeedDates): readonly WithId<Prisma.CrmJobRunUncheckedCreateInput>[] {
  const finished: readonly Omit<Prisma.CrmJobRunUncheckedCreateInput, "id" | "runId">[] = [
    { job: "SOURCE_LEADS", finalStatus: "DONE", createdAt: at(day(-2), 7) },
    { job: "ENRICH_COMPANY", companyId: id(204), finalStatus: "DONE", createdAt: at(day(-4), 10) },
    {
      job: "ENRICH_COMPANY",
      companyId: id(205),
      finalStatus: "FAILED",
      createdAt: at(day(-3), 16),
    },
    { job: "QUALIFY_LEAD", personId: id(404), finalStatus: "DONE", createdAt: at(day(-5), 9) },
    { job: "DAILY_REVIEW", finalStatus: "DONE", createdAt: at(day(-1), 7) },
    { job: "WEEKLY_REVIEW", finalStatus: "DONE", createdAt: at(friday(0), 18) },
    { job: "MISSION_CRA", opportunityId: id(504), finalStatus: "DONE", createdAt: at(day(-6), 17) },
    {
      job: "MISSION_DAILY_REVIEW",
      opportunityId: id(504),
      finalStatus: "DONE",
      createdAt: at(day(-1), 8),
    },
  ]
  return finished.map((run, index) => ({ ...run, id: id(3001 + index), runId: id(3101 + index) }))
}

// Sous les 30 jours de conservation : la liste purge les plus anciennes
const conversations = ({
  at,
  day,
}: SeedDates): readonly (WithId<Prisma.AssistantConversationCreateInput> & {
  turns: { create: WithId<Prisma.AssistantTurnCreateWithoutConversationInput>[] }
})[] => [
  {
    id: id(3201),
    agentConversationId: id(3211),
    title: "Factures en attente",
    startPage: "Facturation",
    createdAt: at(day(-1), 9),
    lastMessageAt: at(day(-1), 10),
    turns: {
      create: [
        {
          id: id(3301),
          runId: id(3311),
          message: "Quelles factures attendent un paiement ?",
          page: "Facturation",
          newSession: false,
          reply: "Une facture attend son paiement : celle de la mission chez Acme Corp.",
          outcome: "DONE",
          createdAt: at(day(-1), 9),
        },
        {
          id: id(3302),
          runId: id(3312),
          message: "Et que reste-t-il à déclarer à l'URSSAF ?",
          page: "Facturation",
          newSession: false,
          reply: "Le mois dernier reste à déclarer.",
          outcome: "DONE",
          createdAt: at(day(-1), 10),
        },
      ],
    },
  },
  {
    id: id(3202),
    agentConversationId: id(3212),
    title: "Préparer l'entretien technique",
    startPage: "Entretiens à venir",
    createdAt: at(day(-5), 14),
    lastMessageAt: at(day(-5), 15),
    turns: {
      create: [
        {
          id: id(3303),
          runId: id(3313),
          message: "Prépare les points à couvrir pour l'entretien technique.",
          page: "Entretiens à venir",
          newSession: false,
          reply:
            "- L'architecture du back-office actuel\n- La stratégie de migration Angular\n- Les attentes sur le mentorat",
          outcome: "DONE",
          createdAt: at(day(-5), 14),
        },
        {
          id: id(3304),
          runId: id(3314),
          message: "Ajoute le contexte de l'entreprise.",
          page: "Entretiens à venir",
          newSession: false,
          outcome: "INTERRUPTED",
          createdAt: at(day(-5), 15),
        },
      ],
    },
  },
]

export async function seedAgents(
  prisma: Prisma.TransactionClient,
  dates: SeedDates,
): Promise<void> {
  await prisma.crmJobRun.createMany({ data: [...jobRuns(dates)] })
  for (const conversation of conversations(dates)) {
    await prisma.assistantConversation.create({ data: conversation })
  }
}
