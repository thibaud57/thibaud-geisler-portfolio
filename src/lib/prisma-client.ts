import { env } from "@/env"
import { PrismaClient } from "@/generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"

// Hors de `prisma.ts`, que `server-only` réserve à Next : le seed crée son client sans lui
export function createPrismaClient(): PrismaClient {
  // Le driver adapter reprend les défauts de `pg`, sans timeout de connexion : une base injoignable
  // ferait attendre la requête indéfiniment. 5 s, le défaut de Prisma 6.
  const adapter = new PrismaPg({
    connectionString: env.DATABASE_URL,
    connectionTimeoutMillis: 5_000,
  })
  return new PrismaClient({
    adapter,
    log: ["warn", "error"],
  })
}
