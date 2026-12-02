"use client"

import { useState, type ReactNode } from "react"

import { ReadOnlyField } from "@/components/features/admin/form/ReadOnlyField"
import { TextareaField } from "@/components/features/admin/form/TextareaField"
import { NOTES_MAX_LENGTH } from "@/lib/schemas/fields"

const NOTES_HELP = "Marqueurs courts, séparés par |"

interface BaseProps {
  id: string
  labelledBy?: string
}

interface EditableProps extends BaseProps {
  readOnly?: false
  label?: ReactNode
  errors: readonly string[] | undefined
  defaultValue: string | null | undefined
  placeholder?: string
}

interface ReadOnlyProps extends BaseProps {
  readOnly: true
  value: string
  loading?: boolean
}

export function NotesField(props: EditableProps | ReadOnlyProps) {
  if (props.readOnly) {
    return (
      <ReadOnlyField
        id={props.id}
        labelledBy={props.labelledBy}
        value={props.value}
        loading={props.loading}
      />
    )
  }
  return <EditableNotes {...props} />
}

function EditableNotes({
  id,
  labelledBy,
  label,
  errors,
  defaultValue,
  placeholder,
}: EditableProps) {
  const initial = defaultValue ?? ""
  const [length, setLength] = useState(initial.length)

  return (
    <TextareaField
      id={id}
      name="notes"
      label={label}
      aria-labelledby={labelledBy}
      maxLength={NOTES_MAX_LENGTH}
      defaultValue={initial}
      placeholder={placeholder}
      errors={errors}
      // Trois lignes au repos : `field-sizing-content` du Textarea ignore `rows`.
      className="min-h-20"
      onChange={(event) => {
        setLength(event.target.value.length)
      }}
      help={
        <span className="flex justify-between gap-2">
          <span>{NOTES_HELP}</span>
          <span className="tabular-nums">
            {length}/{NOTES_MAX_LENGTH}
          </span>
        </span>
      }
    />
  )
}
