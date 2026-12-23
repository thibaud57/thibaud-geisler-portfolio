"use client"

import { useState, type ReactNode } from "react"

import { ComboboxPopover } from "@/components/features/admin/form/ComboboxPopover"
import { describedBy } from "@/components/features/admin/form/field-aria"
import { CommandGroup, CommandItem } from "@/components/ui/command"
import { FormField } from "@/components/ui/form-field"
import type { IconComponent } from "@/lib/icons"
import { NONE_VALUE } from "@/lib/schemas/none-value"

export interface SingleSelectOption {
  value: string
  label: string
  keywords?: readonly string[]
  secondary?: string
  icon?: IconComponent
}

interface Props {
  id: string
  label: string
  options: readonly SingleSelectOption[]
  value: string | null
  onChange: (value: string | null) => void
  errors?: readonly string[]
  name?: string
  // Formulaire visé quand le champ se rend hors de sa balise.
  form?: string
  noneLabel?: string
  // Dans une modale : le verrou de défilement du Dialog parent bloquerait sinon la molette sur la liste.
  modal?: boolean
  // Une valeur sortie des options (fiche opposée ou close) garde son libellé affiché sans réapparaître dans la liste.
  selectedFallback?: { value: string; label: string } | null
  placeholder: string
  searchPlaceholder: string
  emptyMessage: string
  help?: ReactNode
}

export function SingleSelectCombobox({
  id,
  label,
  options,
  value,
  onChange,
  errors,
  name,
  form,
  noneLabel,
  modal,
  selectedFallback,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  help,
}: Props) {
  const [open, setOpen] = useState(false)
  const selectedOption = options.find((option) => option.value === value)
  const selectedLabel =
    selectedOption?.label ?? (selectedFallback?.value === value ? selectedFallback.label : null)
  const SelectedIcon = selectedOption?.icon

  function select(next: string | null) {
    onChange(next)
    setOpen(false)
  }

  return (
    <FormField id={id} label={label} errors={errors} help={help}>
      <ComboboxPopover
        id={id}
        open={open}
        onOpenChange={setOpen}
        modal={modal}
        triggerContent={
          selectedLabel ? (
            <span className="flex min-w-0 items-center gap-2">
              {SelectedIcon ? <SelectedIcon aria-hidden /> : null}
              <span className="truncate">{selectedLabel}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">{noneLabel ?? placeholder}</span>
          )
        }
        ariaInvalid={!!errors?.length}
        ariaDescribedby={describedBy(id, help)}
        searchPlaceholder={searchPlaceholder}
        emptyMessage={emptyMessage}
      >
        <CommandGroup>
          {noneLabel ? (
            <CommandItem
              value={NONE_VALUE}
              keywords={[noneLabel]}
              data-checked={value === null}
              onSelect={() => {
                select(null)
              }}
            >
              {noneLabel}
            </CommandItem>
          ) : null}
          {options.map((option) => (
            <CommandItem
              key={option.value}
              value={option.value}
              keywords={option.keywords ? [...option.keywords] : [option.label]}
              data-checked={value === option.value}
              onSelect={() => {
                select(option.value)
              }}
            >
              {option.icon ? <option.icon aria-hidden /> : null}
              {option.secondary ? (
                <>
                  <span className="truncate">{option.label}</span>
                  <span className="truncate text-muted-foreground">{option.secondary}</span>
                </>
              ) : (
                option.label
              )}
            </CommandItem>
          ))}
        </CommandGroup>
      </ComboboxPopover>
      {name ? (
        <input
          type="hidden"
          form={form}
          name={name}
          value={value ?? (noneLabel ? NONE_VALUE : "")}
        />
      ) : null}
    </FormField>
  )
}
