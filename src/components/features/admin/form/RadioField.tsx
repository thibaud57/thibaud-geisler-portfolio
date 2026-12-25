"use client"

import type { ReactNode } from "react"

import { describedBy } from "@/components/features/admin/form/field-aria"
import { FormField } from "@/components/ui/form-field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { requireOption } from "@/lib/is-one-of"

interface Props<T extends string> {
  id: string
  name: string
  label: string
  options: readonly T[]
  labels: Record<T, string>
  value: T
  onValueChange: (value: T) => void
  errors: readonly string[] | undefined
  help?: ReactNode
}

export function RadioField<T extends string>({
  id,
  name,
  label,
  options,
  labels,
  value,
  onValueChange,
  errors,
  help,
}: Props<T>) {
  return (
    <FormField id={id} label={label} errors={errors} help={help}>
      {/* `aria-label` : un `div` ne se nomme pas par le `htmlFor` du libellé. */}
      <RadioGroup
        id={id}
        aria-label={label}
        value={value}
        onValueChange={(next) => {
          onValueChange(requireOption(options, next))
        }}
        aria-invalid={!!errors?.length}
        aria-describedby={describedBy(id, help)}
        className="flex min-h-8 flex-wrap items-center gap-4"
      >
        {options.map((option) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <RadioGroupItem value={option} />
            {labels[option]}
          </label>
        ))}
      </RadioGroup>
      <input type="hidden" name={name} value={value} />
    </FormField>
  )
}
