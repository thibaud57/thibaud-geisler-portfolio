"use client"

import { Search } from "lucide-react"

import { Input } from "@/components/ui/input"
import { useIsMobile } from "@/hooks/use-mobile"

interface Props {
  value: string
  onChange: (value: string) => void
  placeholder: string
}

export function SearchInput({ value, onChange, placeholder }: Props) {
  const isMobile = useIsMobile()
  return (
    <div className="relative max-w-[320px] min-w-0 flex-1 sm:min-w-[200px]">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        placeholder={isMobile ? "Rechercher" : placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(event) => {
          onChange(event.target.value)
        }}
        // appearance-none : un champ `search` réserve à droite la place de sa croix native, même
        // vide, et coupe le placeholder bien avant le bord. Échap efface toujours le champ.
        className="appearance-none pl-[34px] [&::-webkit-search-cancel-button]:hidden"
      />
    </div>
  )
}
