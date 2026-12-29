import "server-only"

import type { McpDomain } from "@/lib/mcp-domains"
import { comptabiliteUploads } from "@/server/mcp/comptabilite/uploads"
import { crmUploads } from "@/server/mcp/crm/uploads"
import { financesUploads } from "@/server/mcp/finances/uploads"
import { missionsUploads } from "@/server/mcp/missions/uploads"
import { portfolioUploads } from "@/server/mcp/portfolio/uploads"

import type { DomainUploads } from "./targets"

// Seul lieu qui associe un domaine à ses cibles : `targets.ts` n'importe aucun domaine, d'où pas de cycle.
const UPLOADS: Partial<Record<McpDomain, DomainUploads>> = {
  crm: crmUploads,
  portfolio: portfolioUploads,
  missions: missionsUploads,
  comptabilite: comptabiliteUploads,
  finances: financesUploads,
}

export const uploadsOf = (domain: McpDomain): DomainUploads | undefined => UPLOADS[domain]
