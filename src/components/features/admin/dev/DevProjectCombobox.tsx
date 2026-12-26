import type { ComponentProps } from "react"

import { SingleSelectCombobox } from "@/components/features/admin/form/SingleSelectCombobox"
import { DEV_CARD_FIELD_LABELS } from "@/lib/dev/dev-cards"

type Props = Pick<
  ComponentProps<typeof SingleSelectCombobox>,
  "id" | "options" | "value" | "onChange" | "errors" | "help"
>

export function DevProjectCombobox({ options, ...props }: Props) {
  return (
    <SingleSelectCombobox
      {...props}
      options={options.map((option) => ({
        ...option,
        // Le nom ou le dépôt le retrouvent.
        keywords: [option.label, ...(option.secondary ? [option.secondary] : [])],
      }))}
      name="projectId"
      label={DEV_CARD_FIELD_LABELS.projectId}
      modal
      placeholder="Choisir un projet"
      searchPlaceholder="Chercher un projet"
      emptyMessage="Aucun projet ne correspond."
    />
  )
}
