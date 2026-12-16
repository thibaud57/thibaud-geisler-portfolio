"use client"

import { useRouter } from "next/navigation"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { OpportunityId } from "@/lib/ids"
import type { MissionOption } from "@/lib/missions/mission-view"

interface Props {
  options: readonly MissionOption[]
  selectedId: OpportunityId
}

// Un seul texte par option : SelectValue recopie tout l'ItemText dans le déclencheur.
// Le href de chaque option vient de la page : changer de mission garde l'onglet courant.
export function MissionSelect({ options, selectedId }: Props) {
  const router = useRouter()

  return (
    <Select
      value={selectedId}
      onValueChange={(id) => {
        const option = options.find((o) => o.id === id)
        if (option) router.push(option.href)
      }}
    >
      <SelectTrigger aria-label="Mission" size="sm" className="max-w-full min-w-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            {`${option.title} · ${option.meta}`}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
