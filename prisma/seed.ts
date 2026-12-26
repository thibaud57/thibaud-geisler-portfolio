// Point d'entrée de `just db-seed` : les données vivent par domaine dans `prisma/seed/`
import { env } from "@/env"
import { createPrismaClient } from "@/lib/prisma-client"

// `./seed` se résoudrait sur ce fichier
import { seedDevData } from "./seed/index"

const prisma = createPrismaClient()
const outcome = await seedDevData(prisma, { adminEmail: env.ADMIN_EMAIL, now: new Date() })
console.log(outcome === "seeded" ? "Seed de dev appliqué" : "Seed de dev déjà appliqué")
await prisma.$disconnect()
