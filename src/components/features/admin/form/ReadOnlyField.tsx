import type { ReactNode } from "react"

import { describedBy } from "@/components/features/admin/form/field-aria"
import { FormField } from "@/components/ui/form-field"
import { Input } from "@/components/ui/input"

interface Props {
  id: string
  label?: string
  labelledBy?: string
  value: string
  loading?: boolean
  help?: ReactNode
}

// Un Input en lecture seule plutôt qu'un <p> : seul un champ est labelable.
export function ReadOnlyField({ id, label, labelledBy, value, loading = false, help }: Props) {
  return (
    <FormField id={id} label={label} help={help}>
      <Input
        id={id}
        readOnly
        disabled={loading}
        aria-busy={loading}
        aria-labelledby={labelledBy}
        aria-describedby={help ? describedBy(id, help) : undefined}
        value={value}
        className="truncate bg-muted text-muted-foreground dark:bg-muted"
      />
    </FormField>
  )
}
