"use client"

import type { ReactNode } from "react"

import { FormCard } from "@/components/features/admin/form/FormCard"
import { SelectField } from "@/components/features/admin/form/SelectField"
import type { LeadOrigin } from "@/generated/prisma/client"
import {
  DEFAULT_GRID_ORIGIN,
  LEAD_QUALIFICATION_GRID,
  QUALIFICATION_FIELDS,
  QUALIFICATION_MAX,
  tierLabel,
  type QualificationField,
  type QualificationPoints,
} from "@/lib/crm/lead-qualification"
import { LEAD_SECTION_TITLES } from "@/lib/crm/leads"
import { recordFromKeys } from "@/lib/record-from-keys"
import { NONE_LABEL } from "@/lib/schemas/none-value"

interface Props {
  formId: string
  origin: LeadOrigin | null
  points: QualificationPoints
  onPointsChange: (field: QualificationField, points: number | null) => void
  errors: Partial<Record<QualificationField, readonly string[]>>
  action?: ReactNode
}

// Du palier le plus fort au plus faible, comme la maquette.
const tiersOf = (origin: LeadOrigin, field: QualificationField): readonly number[] =>
  LEAD_QUALIFICATION_GRID[origin][field].tiers.map((_, points) => points).reverse()

export function QualificationCard({
  formId,
  origin,
  points,
  onPointsChange,
  errors,
  action,
}: Props) {
  const gridOrigin = origin ?? DEFAULT_GRID_ORIGIN

  return (
    <FormCard title={LEAD_SECTION_TITLES.qualification} action={action}>
      {QUALIFICATION_FIELDS.map((field) => {
        const options = tiersOf(gridOrigin, field).map(String)
        const current = points[field]

        return (
          <SelectField
            key={field}
            id={`${formId}-${field}`}
            name={field}
            label={`${LEAD_QUALIFICATION_GRID[gridOrigin][field].label} (${QUALIFICATION_MAX[field]})`}
            options={options}
            labels={recordFromKeys(options, (tier) => tierLabel(gridOrigin, field, Number(tier)))}
            noneLabel={NONE_LABEL}
            value={current === null ? null : String(current)}
            onValueChange={(value) => {
              onPointsChange(field, value === null ? null : Number(value))
            }}
            errors={errors[field]}
          />
        )
      })}
    </FormCard>
  )
}
