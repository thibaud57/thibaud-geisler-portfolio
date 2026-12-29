"use client"

import { useState } from "react"

import { DateField } from "@/components/features/admin/form/DateField"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FileDropZone } from "@/components/features/admin/form/FileDropZone"
import { NotesField } from "@/components/features/admin/form/NotesField"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { OptionalDateField } from "@/components/features/admin/form/OptionalDateField"
import { RadioField } from "@/components/features/admin/form/RadioField"
import { ReadOnlyField } from "@/components/features/admin/form/ReadOnlyField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import { SingleSelectCombobox } from "@/components/features/admin/form/SingleSelectCombobox"
import type { PurchaseCategory, PurchaseVatKind } from "@/generated/prisma/client"
import { acceptAttribute, acceptedFilesHint } from "@/lib/accepted-files"
import { assertNever } from "@/lib/assert-never"
import { purchaseVatPeriodHelp } from "@/lib/comptabilite/purchase-views"
import {
  isPurchaseCounted,
  PURCHASE_CATEGORY_HELP,
  PURCHASE_CATEGORY_ICONS,
  PURCHASE_CATEGORY_LABELS,
  PURCHASE_FIELD_LABELS as LABELS,
  PURCHASE_VAT_KIND_HELP,
  PURCHASE_VAT_KIND_LABELS,
  purchaseTtcCents,
  purchaseVatCents,
  recoverableVatCents,
  type PurchaseLine,
} from "@/lib/comptabilite/purchases"
import { formatEuroCents } from "@/lib/currency"
import { localToDateOnly, localToday, zonedToday } from "@/lib/date-time"
import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { withCurrentExpense } from "@/lib/finances/expenses"
import { keysOf } from "@/lib/keys-of"
import { MISSION_DOCUMENT_EXTENSIONS } from "@/lib/missions/document-files"
import { typedEuroCents } from "@/lib/schemas/fields"
import type { PurchaseFormState } from "@/server/actions/purchases.types"
import type { AdminPurchase, BudgetLine } from "@/server/queries/comptabilite"

// Ce qui se relit pendant la saisie ; les autres champs restent non contrôlés.
export interface PurchaseValue {
  readonly expenseId: string | null
  readonly category: PurchaseCategory
  readonly vatKind: PurchaseVatKind
  readonly ht: string
  readonly vat: string
  readonly professionalShare: string
  readonly issuedOn: Date | undefined
  readonly paidOn: Date | undefined
}

interface Props {
  idPrefix: string
  // null : création.
  purchase: AdminPurchase | null
  // null : franchise.
  vatLiableSince: Date | null
  expenseOptions: readonly BudgetLine[]
  value: PurchaseValue
  file: File | null
  onChange: (value: PurchaseValue) => void
  onFileSelect: (file: File) => void
  errors: PurchaseFormState["errors"]
}

const CATEGORIES = keysOf(PURCHASE_CATEGORY_LABELS)
const VAT_KINDS = keysOf(PURCHASE_VAT_KIND_LABELS)
const FILE_ACCEPT = acceptAttribute(MISSION_DOCUMENT_EXTENSIONS)
const FILE_HINT = acceptedFilesHint(MISSION_DOCUMENT_EXTENSIONS, MAX_FILE_BYTES)

const typedDay = (date: Date | undefined): Date | null => (date ? localToDateOnly(date) : null)

// Hors bornes, la part que le serveur refusera ne rend rien.
function typedShare(value: string): number {
  const share = Number(value)
  return Number.isInteger(share) && share <= 100 ? share : 0
}

export function PurchaseFields({
  idPrefix,
  purchase,
  vatLiableSince,
  expenseOptions,
  value,
  file,
  onChange,
  onFileSelect,
  errors,
}: Props) {
  const [now] = useState(() => new Date())
  const htCents = typedEuroCents(value.ht)
  const vatCents = typedEuroCents(value.vat)
  const line: PurchaseLine = {
    category: value.category,
    vatKind: value.vatKind,
    htCents: htCents ?? 0,
    vatCents,
    professionalShare: typedShare(value.professionalShare),
    // Sans date saisie, l'assujettissement se juge au jour même.
    issuedOn: typedDay(value.issuedOn) ?? zonedToday(now),
    paidOn: typedDay(value.paidOn),
    hasFile: file !== null || !!purchase?.file,
  }
  const counts = isPurchaseCounted(line, {
    vatLiableSince,
    attached: purchase?.attached === true,
  })
  const recoverableCents = counts ? recoverableVatCents(line) : 0

  function vatAmountField() {
    const id = `${idPrefix}-vatCents`
    switch (value.vatKind) {
      case "FACTUREE":
        return (
          <NumberField
            id={id}
            name="vatCents"
            label={LABELS.vat}
            decimal
            min={0}
            step={0.01}
            placeholder="200"
            value={value.vat}
            onChange={(event) => {
              onChange({ ...value, vat: event.target.value })
            }}
            help={
              htCents !== null && vatCents !== null
                ? `${LABELS.ttc} : ${formatEuroCents(purchaseTtcCents(line))}`
                : undefined
            }
            errors={errors.vatCents}
          />
        )
      // Sans `name` pour ces deux-là : un montant envoyé hors TVA facturée serait refusé.
      case "AUTOLIQUIDEE":
        return (
          <ReadOnlyField
            id={id}
            label={LABELS.vat}
            value={htCents === null ? "" : formatEuroCents(purchaseVatCents(line))}
            help="Calculé à 20 %"
          />
        )
      case "SANS_TVA":
        return (
          <FieldInput
            id={id}
            label={LABELS.vat}
            value=""
            readOnly
            disabled
            errors={errors.vatCents}
          />
        )
      default:
        return assertNever(value.vatKind)
    }
  }

  return (
    <>
      <FieldInput
        id={`${idPrefix}-label`}
        name="label"
        label={LABELS.label}
        defaultValue={purchase?.label ?? ""}
        placeholder="Écran 27 pouces"
        errors={errors.label}
      />
      <FieldInput
        id={`${idPrefix}-supplier`}
        name="supplier"
        label={LABELS.supplier}
        defaultValue={purchase?.supplier ?? ""}
        placeholder="Acme Store"
        errors={errors.supplier}
      />
      <FieldInput
        id={`${idPrefix}-invoiceNumber`}
        name="invoiceNumber"
        label={LABELS.invoiceNumber}
        defaultValue={purchase?.invoiceNumber ?? ""}
        placeholder="GS-20480"
        errors={errors.invoiceNumber}
      />
      <SingleSelectCombobox
        id={`${idPrefix}-expenseId`}
        name="expenseId"
        label={LABELS.budgetLine}
        options={withCurrentExpense(expenseOptions, purchase?.expense ?? null).map(
          ({ id, name }) => ({ value: id, label: name }),
        )}
        value={value.expenseId}
        onChange={(expenseId) => {
          onChange({ ...value, expenseId })
        }}
        noneLabel="Aucune"
        placeholder="Aucune"
        searchPlaceholder="Chercher une ligne"
        emptyMessage="Aucune ligne ne correspond."
        help="Pour la facture d'un abonnement"
        errors={errors.expenseId}
      />
      <SelectField
        id={`${idPrefix}-category`}
        name="category"
        label={LABELS.category}
        options={CATEGORIES}
        labels={PURCHASE_CATEGORY_LABELS}
        icons={PURCHASE_CATEGORY_ICONS}
        value={value.category}
        onValueChange={(category) => {
          onChange({ ...value, category })
        }}
        help={PURCHASE_CATEGORY_HELP[value.category]}
        errors={errors.category}
      />
      <NumberField
        id={`${idPrefix}-professionalShare`}
        name="professionalShare"
        label={LABELS.professionalShare}
        min={1}
        max={100}
        step={1}
        value={value.professionalShare}
        onChange={(event) => {
          onChange({ ...value, professionalShare: event.target.value })
        }}
        help={
          recoverableCents > 0
            ? `${LABELS.recoverable} : ${formatEuroCents(recoverableCents)}`
            : undefined
        }
        errors={errors.professionalShare}
      />
      <div className="sm:col-span-2">
        <RadioField
          id={`${idPrefix}-vatKind`}
          name="vatKind"
          label={LABELS.vatKind}
          options={VAT_KINDS}
          labels={PURCHASE_VAT_KIND_LABELS}
          value={value.vatKind}
          onValueChange={(vatKind) => {
            onChange({ ...value, vatKind })
          }}
          help={PURCHASE_VAT_KIND_HELP[value.vatKind]}
          errors={errors.vatKind}
        />
      </div>
      <NumberField
        id={`${idPrefix}-htCents`}
        name="htCents"
        label={LABELS.ht}
        decimal
        min={0}
        step={0.01}
        placeholder="1000"
        value={value.ht}
        onChange={(event) => {
          onChange({ ...value, ht: event.target.value })
        }}
        errors={errors.htCents}
      />
      {vatAmountField()}
      <DateField
        id={`${idPrefix}-issuedOn`}
        name="issuedOn"
        label={LABELS.issuedOn}
        value={value.issuedOn}
        onChange={(issuedOn) => {
          onChange({ ...value, issuedOn })
        }}
        errors={errors.issuedOn}
      />
      <OptionalDateField
        id={`${idPrefix}-paidOn`}
        name="paidOn"
        label={LABELS.paidOn}
        value={value.paidOn}
        onChange={(paidOn) => {
          onChange({ ...value, paidOn })
        }}
        disabled={{ after: localToday(now) }}
        help={purchase ? purchaseVatPeriodHelp(purchase) : undefined}
        errors={errors.paidOn}
      />
      <div className="sm:col-span-2">
        <NotesField
          id={`${idPrefix}-notes`}
          label={LABELS.notes}
          defaultValue={purchase?.notes}
          placeholder="Garantie deux ans | acheté en ligne"
          errors={errors.notes}
        />
      </div>
      <div className="sm:col-span-2">
        <FileDropZone
          id={`${idPrefix}-file`}
          accept={FILE_ACCEPT}
          hint={FILE_HINT}
          currentFileName={purchase?.file?.fileName}
          file={file}
          onSelect={onFileSelect}
          errors={errors.file}
        />
      </div>
    </>
  )
}
