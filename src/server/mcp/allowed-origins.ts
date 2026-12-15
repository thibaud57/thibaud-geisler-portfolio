import { env } from "@/env"

// Noms d'hôte, pas des origines : c'est ce qu'attend `originValidationResponse`.
export const ALLOWED_ORIGIN_HOSTNAMES = [new URL(env.NEXT_PUBLIC_SITE_URL).hostname]
