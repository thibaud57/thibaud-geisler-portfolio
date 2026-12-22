import type { ComponentProps, ReactNode } from "react"

import { ItemFields, ItemTextField } from "@/components/features/admin/display/ItemRow"
import { GroupField } from "@/components/features/admin/missions/workstreams/GroupField"
import { FormField } from "@/components/ui/form-field"

interface Props {
  formId: string
  label: Omit<ComponentProps<typeof ItemTextField>, "id" | "name" | "errors">
  groups: readonly string[]
  defaultGroup?: string | null
  errors: { readonly label?: readonly string[]; readonly group?: readonly string[] }
  actions?: ReactNode
}

// La rangée commune à une tâche et à un livrable, à l'ajout comme en modification.
export function GroupedItemFields({ formId, label, groups, defaultGroup, errors, actions }: Props) {
  return (
    <ItemFields
      main={<ItemTextField id={`${formId}-label`} name="label" errors={errors.label} {...label} />}
      side={
        <FormField id={`${formId}-group`} errors={errors.group}>
          <GroupField
            id={`${formId}-group`}
            name="group"
            groups={groups}
            defaultValue={defaultGroup}
          />
        </FormField>
      }
      actions={actions}
    />
  )
}

// Le titre d'un groupe, dans la liste de ses éléments.
export function GroupHeading({ name, meta }: { name: string; meta?: string }) {
  return (
    <li className="mt-2 first:mt-0">
      <h4 className="flex items-baseline gap-2 text-sm font-medium">
        {name}
        {meta ? (
          <span className="text-xs font-normal text-muted-foreground tabular-nums">{meta}</span>
        ) : null}
      </h4>
    </li>
  )
}
