import "server-only"
import { McpServer } from "@modelcontextprotocol/server"

import type { McpDomain } from "@/lib/mcp-domains"
import { comptabiliteDomain } from "@/server/mcp/comptabilite/domain"
import { COMPTABILITE_ENTITY_NAMES } from "@/server/mcp/comptabilite/registry"
import { crmDomain } from "@/server/mcp/crm/domain"
import { CRM_ENTITY_NAMES } from "@/server/mcp/crm/registry"
import { devDomain } from "@/server/mcp/dev/domain"
import { DEV_ENTITY_NAMES } from "@/server/mcp/dev/registry"
import { domainToolsOf, type McpDomainConfig } from "@/server/mcp/domain-tools"
import { financesDomain } from "@/server/mcp/finances/domain"
import { FINANCES_ENTITY_NAMES } from "@/server/mcp/finances/registry"
import { missionsDomain } from "@/server/mcp/missions/domain"
import { MISSIONS_ENTITY_NAMES } from "@/server/mcp/missions/registry"
import { portfolioDomain } from "@/server/mcp/portfolio/domain"
import { PORTFOLIO_ENTITY_NAMES } from "@/server/mcp/portfolio/registry"
import { uploadsOf } from "@/server/mcp/upload/registry"

// Les instructions (dépôt et suppression) ne décrivent jamais un outil que le serveur du domaine n'expose pas.
const uploadInstructions = (domain: McpDomain): string =>
  uploadsOf(domain)
    ? ` ${domain}_upload sends a local file to one of its targets (the tool lists them): call it only once the owner's proposal names the target and the file, then run the command it returns.`
    : ""

const deleteInstructions = (domain: McpDomain, config: McpDomainConfig<string>): string =>
  config.texts.delete === undefined
    ? ""
    : ` ${domain}_delete removes a record for good: it takes the exact name of the record, and only the owner's proposal that names it allows the call.`

const DOMAINS: Record<
  McpDomain,
  { instructions: string; registerTools: (server: McpServer) => void }
> = {
  crm: {
    // Tirée du registre : écrite à la main, elle ne citait que les entreprises après l'ajout des autres entités
    instructions: `Freelance CRM of this app, entities: ${CRM_ENTITY_NAMES.join(", ")}. Use these tools when the user asks about a CRM record.${deleteInstructions("crm", crmDomain)}${uploadInstructions("crm")}`,
    registerTools: domainToolsOf(crmDomain),
  },
  portfolio: {
    instructions: `Portfolio of this app, entities: ${PORTFOLIO_ENTITY_NAMES.join(", ")}. Use these tools when the user asks about a portfolio record.${deleteInstructions("portfolio", portfolioDomain)}${uploadInstructions("portfolio")}`,
    registerTools: domainToolsOf(portfolioDomain),
  },
  missions: {
    instructions: `Freelance missions of this app (an accepted opportunity and its follow-up), entities: ${MISSIONS_ENTITY_NAMES.join(", ")}. Use these tools when the user asks about a mission, its phases, its contract documents, its activity reports or its workstreams.${deleteInstructions("missions", missionsDomain)}${uploadInstructions("missions")}`,
    registerTools: domainToolsOf(missionsDomain),
  },
  dev: {
    instructions: `Development tracking of this app (the private development projects of the owner, not their public case studies), entities: ${DEV_ENTITY_NAMES.join(", ")}. Use these tools when the user asks about a development project, its journal or a card of its Kanban.${deleteInstructions("dev", devDomain)}${uploadInstructions("dev")}`,
    registerTools: domainToolsOf(devDomain),
  },
  comptabilite: {
    instructions: `Accounting of the owner's freelance company, entities: ${COMPTABILITE_ENTITY_NAMES.join(", ")}. Use these tools when the user asks about an invoice, a purchase, an accounting rate or a URSSAF or VAT declaration.${deleteInstructions("comptabilite", comptabiliteDomain)}${uploadInstructions("comptabilite")}`,
    registerTools: domainToolsOf(comptabiliteDomain),
  },
  finances: {
    instructions: `Personal and professional finances of the owner, entities: ${FINANCES_ENTITY_NAMES.join(", ")}. Use these tools when the user asks about a finance record. Create or change only what the owner's proposal names, and never write a login, a code or a full account or contract number.${deleteInstructions("finances", financesDomain)}${uploadInstructions("finances")}`,
    registerTools: domainToolsOf(financesDomain),
  },
}

// Une instance neuve par requête : la factory de createMcpHandler l'exige
export function buildServer(domain: McpDomain): McpServer {
  const { instructions, registerTools } = DOMAINS[domain]
  const server = new McpServer({ name: `portfolio-${domain}`, version: "1.0.0" }, { instructions })
  registerTools(server)
  return server
}
