import type { OutsideEuFramework } from "@/generated/prisma/browser"

interface Transfer {
  readonly country: string
  readonly framework: OutsideEuFramework
}

export interface TransferGroup {
  readonly framework: OutsideEuFramework
  readonly countries: readonly string[]
}

// Une garantie par groupe, dans l'ordre de première apparition : « États-Unis - DPF ; Singapour - CCT »
export function groupByFramework(transfers: readonly Transfer[]): readonly TransferGroup[] {
  const frameworks = [...new Set(transfers.map(({ framework }) => framework))]
  return frameworks.map((framework) => ({
    framework,
    countries: transfers
      .filter((transfer) => transfer.framework === framework)
      .map(({ country }) => country),
  }))
}
