"use client"

import { useState } from "react"

import { DateField } from "@/components/features/admin/form/DateField"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FileDropZone } from "@/components/features/admin/form/FileDropZone"
import { NotesField } from "@/components/features/admin/form/NotesField"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { OptionalDateField } from "@/components/features/admin/form/OptionalDateField"
import { RadioField } from "@/components/features/admin/form/RadioField"
import type { InvoiceUnit } from "@/generated/prisma/client"
import { acceptAttribute, acceptedFilesHint } from "@/lib/accepted-files"
import { INVOICE_FILE_EXTENSIONS } from "@/lib/comptabilite/invoice-files"
import { hundredths, type InvoiceValue } from "@/lib/comptabilite/invoice-form"
import {
  INVOICE_FIELD_LABELS as LABELS,
  INVOICE_UNIT_LABELS,
  invoiceDueOn,
} from "@/lib/comptabilite/invoices"
import { formatDateOnly, isoDayToDate, localToday, toIsoDate } from "@/lib/date-time"
import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { keysOf } from "@/lib/keys-of"
import type { InvoiceFormState } from "@/server/actions/invoices.types"
import type { AdminInvoice } from "@/server/queries/comptabilite"

interface Props {
  idPrefix: string
  // null : création.
  invoice: AdminInvoice | null
  defaultVatRateBp: number | null
  value: InvoiceValue
  file: File | null
  onChange: (value: InvoiceValue) => void
  onUnitChange: (unit: InvoiceUnit) => void
  onFileSelect: (file: File) => void
  errors: InvoiceFormState["errors"]
}

const UNITS = keysOf(INVOICE_UNIT_LABELS)
const FILE_ACCEPT = acceptAttribute(INVOICE_FILE_EXTENSIONS)
const FILE_HINT = acceptedFilesHint(INVOICE_FILE_EXTENSIONS, MAX_FILE_BYTES)

const dueHelp = (issuedOn: Date): string =>
  `Échéance le ${formatDateOnly(invoiceDueOn(isoDayToDate(toIsoDate(issuedOn))))}`

export function InvoiceFields({
  idPrefix,
  invoice,
  defaultVatRateBp,
  value,
  file,
  onChange,
  onUnitChange,
  onFileSelect,
  errors,
}: Props) {
  const [today] = useState(() => localToday(new Date()))
  const currentFileName = invoice?.file?.fileName

  return (
    <>
      <FieldInput
        id={`${idPrefix}-number`}
        name="number"
        label={LABELS.number}
        defaultValue={invoice?.number ?? ""}
        placeholder="F202601-1"
        help="Tel qu'imprimé sur la facture Indy"
        errors={errors.number}
      />
      <DateField
        id={`${idPrefix}-issuedOn`}
        name="issuedOn"
        label={LABELS.issuedOn}
        value={value.issuedOn}
        onChange={(issuedOn) => {
          onChange({ ...value, issuedOn })
        }}
        help={value.issuedOn ? dueHelp(value.issuedOn) : undefined}
        errors={errors.issuedOn}
      />
      <RadioField
        id={`${idPrefix}-unit`}
        name="unit"
        label={LABELS.unit}
        options={UNITS}
        labels={INVOICE_UNIT_LABELS}
        value={value.unit}
        onValueChange={onUnitChange}
        errors={errors.unit}
      />
      <NumberField
        id={`${idPrefix}-quantity`}
        name="quantity"
        label={LABELS.quantity}
        decimal
        min={0}
        step={0.5}
        value={value.quantity}
        onChange={(event) => {
          onChange({ ...value, quantity: event.target.value })
        }}
        errors={errors.quantity}
      />
      <NumberField
        id={`${idPrefix}-dailyRate`}
        name="dailyRate"
        label={LABELS.dailyRate}
        min={0}
        step={10}
        value={value.dailyRate}
        onChange={(event) => {
          onChange({ ...value, dailyRate: event.target.value })
        }}
        errors={errors.dailyRate}
      />
      <NumberField
        id={`${idPrefix}-vatRate`}
        name="vatRateBp"
        label={LABELS.vatRate}
        decimal
        min={0}
        defaultValue={hundredths(invoice ? invoice.vatRateBp : defaultVatRateBp)}
        help="Vide : franchise en base. 0 : autoliquidation"
        errors={errors.vatRateBp}
      />
      <NumberField
        id={`${idPrefix}-vatBase`}
        name="vatBaseCents"
        label={LABELS.vatBase}
        decimal
        min={0}
        defaultValue={hundredths(invoice?.vatBaseCents ?? null)}
        help="Seulement pour une facture mixte"
        errors={errors.vatBaseCents}
      />
      <OptionalDateField
        id={`${idPrefix}-paidOn`}
        name="paidOn"
        label={LABELS.paidOn}
        value={value.paidOn}
        onChange={(paidOn) => {
          onChange({ ...value, paidOn })
        }}
        disabled={{ after: today }}
        errors={errors.paidOn}
      />
      <div className="sm:col-span-2">
        <NotesField
          id={`${idPrefix}-notes`}
          label={LABELS.notes}
          defaultValue={invoice?.notes}
          errors={errors.notes}
        />
      </div>
      <div className="sm:col-span-2">
        <FileDropZone
          id={`${idPrefix}-file`}
          accept={FILE_ACCEPT}
          hint={currentFileName ? `Fichier actuel : ${currentFileName} · ${FILE_HINT}` : FILE_HINT}
          file={file}
          onSelect={onFileSelect}
          errors={errors.file}
        />
      </div>
    </>
  )
}
