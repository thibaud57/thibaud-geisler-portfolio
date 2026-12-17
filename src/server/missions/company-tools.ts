import "server-only"

import type { CompanyId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { CompanyToolsInput } from "@/lib/schemas/company-tool"
import { lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult } from "@/server/result"

export type CompanyToolsError = { code: "company_not_found" } | { code: "tool_not_found" }

export async function setCompanyTools(
  companyId: CompanyId,
  input: CompanyToolsInput,
): Promise<DomainResult<true, CompanyToolsError>> {
  return prisma.$transaction(async (tx): Promise<DomainResult<true, CompanyToolsError>> => {
    // Premier ordre : deux enregistrements concurrents de la liste se suivent au lieu de se mêler.
    await lockRow(tx, "Company", companyId)
    const company = await tx.company.findUnique({ where: { id: companyId }, select: { id: true } })
    if (!company) return fail({ code: "company_not_found" })

    const stored = await tx.companyTool.findMany({
      where: { companyId },
      select: { id: true, name: true },
    })
    const storedNames = new Map(stored.map((tool) => [tool.id, tool.name]))
    const kept = input.tools.flatMap((tool, position) =>
      tool.id === undefined ? [] : [{ id: tool.id, name: tool.name, kind: tool.kind, position }],
    )
    if (kept.some((tool) => !storedNames.has(tool.id))) return fail({ code: "tool_not_found" })

    // Les documents déposés gardent le nom de l'outil retiré (`onDelete: SetNull`).
    const keptIds = kept.map((tool) => tool.id)
    await tx.companyTool.deleteMany({ where: { companyId, id: { notIn: keptIds } } })

    // Un échange de noms entre deux outils heurte l'unicité `(companyId, name)` : les outils renommés passent d'abord par leur identifiant.
    for (const tool of kept.filter((tool) => storedNames.get(tool.id) !== tool.name)) {
      await tx.companyTool.update({ where: { id: tool.id }, data: { name: tool.id } })
    }
    for (const tool of kept) {
      await tx.companyTool.update({
        where: { id: tool.id },
        data: { name: tool.name, kind: tool.kind, position: tool.position },
      })
    }

    const created = input.tools.flatMap((tool, position) =>
      tool.id === undefined ? [{ companyId, name: tool.name, kind: tool.kind, position }] : [],
    )
    await tx.companyTool.createMany({ data: created })
    return ok(true)
  })
}
