import { CompanyCombobox } from "@/components/features/admin/form/CompanyCombobox"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { NotesField } from "@/components/features/admin/form/NotesField"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import type { PlacementCategory, PlacementStatus } from "@/generated/prisma/client"
import {
  PLACEMENT_CATEGORIES,
  PLACEMENT_CATEGORY_ICONS,
  PLACEMENT_CATEGORY_LABELS,
  PLACEMENT_FIELD_LABELS as LABELS,
  PLACEMENT_STATUS_ICONS,
  PLACEMENT_STATUS_LABELS,
  isInvested,
} from "@/lib/finances/placements"
import { keysOf } from "@/lib/keys-of"
import { hundredths } from "@/lib/schemas/fields"
import type { PlacementFormState } from "@/server/actions/placements.types"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminPlacement } from "@/server/queries/finances"

const STATUSES = keysOf(PLACEMENT_STATUS_LABELS)

// Les seules valeurs que leurs contrôles exigent en état ; le reste est non contrôlé.
export interface PlacementValue {
  readonly companyId: string | null
  readonly category: PlacementCategory
  readonly status: PlacementStatus
  // Gardée pendant que le champ est désactivé : une catégorie investie la retrouve.
  readonly targetShare: string
}

export function placementValueOf(placement: AdminPlacement | null): PlacementValue {
  return {
    companyId: placement?.company.id ?? null,
    category: placement?.category ?? "ACTIONS",
    status: placement?.status ?? "EN_COURS",
    targetShare: String(placement?.targetShare ?? ""),
  }
}

interface Props {
  idPrefix: string
  // null : création.
  placement: AdminPlacement | null
  companies: readonly CompanyOption[]
  value: PlacementValue
  onChange: (value: PlacementValue) => void
  errors: PlacementFormState["errors"]
}

export function PlacementFields({
  idPrefix,
  placement,
  companies,
  value,
  onChange,
  errors,
}: Props) {
  const invested = isInvested(value)

  return (
    <>
      <FieldInput
        id={`${idPrefix}-name`}
        name="name"
        label={LABELS.name}
        defaultValue={placement?.name ?? ""}
        placeholder="ETF Monde"
        errors={errors.name}
      />
      <CompanyCombobox
        id={`${idPrefix}-companyId`}
        label={LABELS.company}
        options={companies}
        value={value.companyId}
        onChange={(companyId) => {
          onChange({ ...value, companyId })
        }}
        nullable={false}
        errors={errors.companyId}
      />
      <SelectField
        id={`${idPrefix}-category`}
        name="category"
        label={LABELS.category}
        options={PLACEMENT_CATEGORIES}
        labels={PLACEMENT_CATEGORY_LABELS}
        icons={PLACEMENT_CATEGORY_ICONS}
        value={value.category}
        onValueChange={(category) => {
          onChange({ ...value, category })
        }}
        errors={errors.category}
      />
      <FieldInput
        id={`${idPrefix}-vehicle`}
        name="vehicle"
        label={LABELS.vehicle}
        defaultValue={placement?.vehicle ?? ""}
        placeholder="PEA"
        errors={errors.vehicle}
      />
      <NumberField
        id={`${idPrefix}-monthlyPaymentCents`}
        name="monthlyPaymentCents"
        label={LABELS.monthlyPayment}
        decimal
        min={0}
        step={0.01}
        placeholder="500"
        defaultValue={hundredths(placement?.monthlyPaymentCents ?? null)}
        help="Apparaît dans Budget"
        errors={errors.monthlyPaymentCents}
      />
      <NumberField
        id={`${idPrefix}-paymentDay`}
        name="paymentDay"
        label={LABELS.paymentDay}
        min={1}
        max={31}
        step={1}
        placeholder="15"
        defaultValue={placement?.paymentDay ?? ""}
        errors={errors.paymentDay}
      />
      <NumberField
        id={`${idPrefix}-targetShare`}
        name="targetShare"
        label={LABELS.targetShare}
        min={1}
        max={100}
        step={1}
        placeholder={invested ? "65" : undefined}
        value={invested ? value.targetShare : ""}
        onChange={(event) => {
          onChange({ ...value, targetShare: event.target.value })
        }}
        disabled={!invested}
        help={invested ? "Sa part visée parmi les placements investis" : "Hors répartition"}
        errors={invested ? errors.targetShare : undefined}
      />
      <SelectField
        id={`${idPrefix}-status`}
        name="status"
        label={LABELS.status}
        options={STATUSES}
        labels={PLACEMENT_STATUS_LABELS}
        icons={PLACEMENT_STATUS_ICONS}
        value={value.status}
        onValueChange={(status) => {
          onChange({ ...value, status })
        }}
        errors={errors.status}
      />
      <div className="sm:col-span-2">
        <NotesField
          id={`${idPrefix}-notes`}
          label={LABELS.notes}
          defaultValue={placement?.notes}
          placeholder="Une précision utile"
          errors={errors.notes}
        />
      </div>
    </>
  )
}
