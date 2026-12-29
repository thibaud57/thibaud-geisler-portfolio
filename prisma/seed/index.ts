// Données de dev fictives pour une base neuve (worker de pilotage, poste après db-reset)
import type { Prisma, PrismaClient } from "@/generated/prisma/client"

import { seedAccounting } from "./accounting"
import { seedAgents } from "./agents"
import { seedCrm } from "./crm"
import { seedDates } from "./dates"
import { seedDevTracking } from "./dev"
import { seedFinances } from "./finances"
import { SEED_MARKER_TAG_ID } from "./ids"
import { seedMissions } from "./missions"
import { seedPortfolio, seedPublisher } from "./site"

type SeedOutcome = "seeded" | "already_seeded"

interface SeedOptions {
  readonly adminEmail: string
  readonly now: Date
}

async function seedAll(
  tx: Prisma.TransactionClient,
  { adminEmail, now }: SeedOptions,
): Promise<SeedOutcome> {
  if ((await tx.tag.findUnique({ where: { id: SEED_MARKER_TAG_ID } })) !== null) {
    return "already_seeded"
  }
  // Une base qui porte déjà des projets ou des entreprises sans ceux du seed est une vraie base de dev : on n'y mêle rien
  if ((await tx.project.count()) > 0 || (await tx.company.count()) > 0) {
    throw new Error(
      "Base non vide : le seed ne vise qu'une base neuve, lancer just db-reset d'abord",
    )
  }

  const dates = seedDates(now)
  // L'ordre suit les clés étrangères
  await seedPublisher(tx, dates, adminEmail)
  await seedCrm(tx, dates)
  await seedPortfolio(tx, dates)
  await seedMissions(tx, dates)
  await seedAccounting(tx, dates)
  await seedFinances(tx, dates)
  await seedDevTracking(tx, dates)
  await seedAgents(tx, dates)
  return "seeded"
}

// Une seule transaction : un échec au milieu laisserait sinon une base partielle, annoncée déjà semée
export function seedDevData(prisma: PrismaClient, options: SeedOptions): Promise<SeedOutcome> {
  // Le défaut de 5 s ne couvre pas un passage entier sur une machine chargée
  return prisma.$transaction((tx) => seedAll(tx, options), { timeout: 60_000 })
}
