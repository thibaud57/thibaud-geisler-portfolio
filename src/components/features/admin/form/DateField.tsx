"use client"

import type { ComponentProps } from "react"

import { DatePicker } from "@/components/features/admin/form/DatePicker"
import { FormField } from "@/components/ui/form-field"
import { toIsoDate } from "@/lib/date-time"

type PickerProps = Pick<
  ComponentProps<typeof DatePicker>,
  | "placeholder"
  | "formatValue"
  | "defaultMonth"
  | "disabled"
  | "required"
  | "clearLabel"
  | "aria-label"
  | "className"
>

interface Props extends PickerProps {
  id: string
  name: string
  label?: string
  value: Date | undefined
  onChange: (date: Date | undefined) => void
  errors: readonly string[] | undefined
  help?: string
}

export function DateField({
  id,
  name,
  label,
  value,
  onChange,
  errors,
  help,
  ...pickerProps
}: Props) {
  return (
    <FormField id={id} label={label} errors={errors} help={help}>
      <DatePicker
        id={id}
        help={help}
        value={value}
        onChange={onChange}
        invalid={!!errors?.length}
        {...pickerProps}
      />
      <input type="hidden" name={name} value={value ? toIsoDate(value) : ""} />
    </FormField>
  )
}
