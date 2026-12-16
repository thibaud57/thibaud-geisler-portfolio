"use client"

import { useState } from "react"

import { CommandGroup, CommandItem, Command, CommandList } from "@/components/ui/command"
import { Input } from "@/components/ui/input"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"

interface Props {
  id: string
  name: string
  // Groupes déjà employés dans le chantier : une suggestion, la saisie reste libre.
  groups: readonly string[]
  defaultValue?: string | null
}

export function GroupField({ id, name, groups, defaultValue }: Props) {
  const [value, setValue] = useState(defaultValue ?? "")
  const [open, setOpen] = useState(false)

  const needle = normalizeForSearch(value.trim())
  const suggestions = groups.filter((group) => group !== value && matchesSearch(needle, group))

  return (
    <Popover open={open && suggestions.length > 0} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <Input
          id={id}
          name={name}
          value={value}
          placeholder="Groupe"
          aria-label="Groupe"
          autoComplete="off"
          onChange={(event) => {
            setValue(event.target.value)
            setOpen(true)
          }}
          onFocus={() => {
            setOpen(true)
          }}
          onClick={() => {
            setOpen(true)
          }}
        />
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="w-(--radix-popper-anchor-width) p-0"
        // Le focus reste dans le champ : la saisie continue pendant que la liste est ouverte.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
        }}
      >
        <Command shouldFilter={false}>
          <CommandList>
            <CommandGroup>
              {suggestions.map((group) => (
                <CommandItem
                  key={group}
                  value={group}
                  onSelect={() => {
                    setValue(group)
                    setOpen(false)
                  }}
                >
                  {group}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
