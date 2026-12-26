"use client"

import { useMemo, useRef, useState } from "react"
import { X } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { ComboboxPopover } from "@/components/features/admin/form/ComboboxPopover"
import { CommandGroup, CommandItem } from "@/components/ui/command"
import type { IconComponent } from "@/lib/icons"

export interface ComboboxOption<T extends string = string> {
  value: T
  label: string
  hint?: string
}

interface Props<T extends string> {
  id: string
  name: string
  // Formulaire visé quand le champ se rend hors de sa balise.
  form?: string
  options: readonly ComboboxOption<T>[]
  icons?: Partial<Record<T, IconComponent | null>>
  selected: readonly T[]
  onChange: (next: readonly T[]) => void
  placeholder: string
  searchPlaceholder: string
  emptyMessage: string
  ariaInvalid?: boolean
  ariaDescribedby?: string
}

export function MultiSelectCombobox<T extends string>({
  id,
  name,
  form,
  options,
  icons,
  selected,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  ariaInvalid,
  ariaDescribedby,
}: Props<T>) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionByValue = useMemo(
    () => new Map(options.map((option) => [option.value, option])),
    [options],
  )

  const iconOf = (value: T): IconComponent | null | undefined => icons?.[value]

  function toggle(value: T) {
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value])
  }

  // Sans ça, retirer une puce au clavier détruit l'élément focalisé et le focus retombe sur body.
  function removeSelected(value: T) {
    toggle(value)
    triggerRef.current?.focus()
  }

  return (
    <div className="flex flex-col gap-2">
      <ComboboxPopover
        id={id}
        open={open}
        onOpenChange={setOpen}
        triggerRef={triggerRef}
        triggerContent={<span className="text-muted-foreground">{placeholder}</span>}
        ariaInvalid={ariaInvalid}
        ariaDescribedby={ariaDescribedby}
        searchPlaceholder={searchPlaceholder}
        emptyMessage={emptyMessage}
      >
        <CommandGroup>
          {options.map((option) => {
            const Icon = iconOf(option.value)
            return (
              <CommandItem
                key={option.value}
                value={option.value}
                keywords={option.hint ? [option.label, option.hint] : [option.label]}
                data-checked={selected.includes(option.value)}
                onSelect={() => {
                  toggle(option.value)
                }}
              >
                {Icon ? <Icon aria-hidden /> : null}
                {option.hint ? (
                  <>
                    <span className="truncate">{option.label}</span>
                    <span className="truncate text-muted-foreground">{option.hint}</span>
                  </>
                ) : (
                  option.label
                )}
              </CommandItem>
            )
          })}
        </CommandGroup>
      </ComboboxPopover>

      {selected.length > 0 ? (
        <div role="list" className="flex flex-wrap gap-1.5">
          {selected.map((value) => {
            const Icon = iconOf(value)
            const label = optionByValue.get(value)?.label ?? value
            return (
              <Badge key={value} variant="secondary" role="listitem" className="gap-1">
                {Icon ? <Icon aria-hidden /> : null}
                {label}
                <button
                  type="button"
                  aria-label={`Retirer ${label}`}
                  onClick={() => {
                    removeSelected(value)
                  }}
                >
                  <X className="size-3 text-muted-foreground" />
                </button>
              </Badge>
            )
          })}
        </div>
      ) : null}

      {selected.map((value) => (
        <input key={value} type="hidden" form={form} name={name} value={value} />
      ))}
    </div>
  )
}
