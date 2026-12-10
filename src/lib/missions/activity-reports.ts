export function expectedTools<T extends { id: string }>(
  clientTools: readonly T[],
  contractorTools: readonly T[],
): T[] {
  const clientIds = new Set(clientTools.map((tool) => tool.id))
  return [...clientTools, ...contractorTools.filter((tool) => !clientIds.has(tool.id))]
}

export function missingTools<T extends { id: string }>(
  expected: readonly T[],
  deposited: readonly { toolId: string | null }[],
): T[] {
  const depositedIds = new Set(deposited.map((document) => document.toolId))
  return expected.filter((tool) => !depositedIds.has(tool.id))
}

export function recipientCandidateCompanyIds(mission: {
  clientId: string | null
  intermediaryId: string | null
  contractorIds: readonly string[]
}): string[] {
  const ids = [mission.clientId, mission.intermediaryId, ...mission.contractorIds].filter(
    (id) => id !== null,
  )
  return [...new Set(ids)]
}
