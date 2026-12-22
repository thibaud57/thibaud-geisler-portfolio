"use client"

import { useActionState, useId, useState, type ReactNode } from "react"

import { InvoiceFields } from "@/components/features/admin/comptabilite/facturation/InvoiceFields"
import { NewInvoiceTrigger } from "@/components/features/admin/comptabilite/facturation/NewInvoiceTrigger"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { SingleSelectCombobox } from "@/components/features/admin/form/SingleSelectCombobox"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { initialValue, quantityOf, unavailableReason } from "@/lib/comptabilite/invoice-form"
import { invoiceCompanies } from "@/lib/comptabilite/invoice-views"
import { formatInvoiceQuantity } from "@/lib/comptabilite/invoices"
import { formatMonthYear } from "@/lib/date-time"
import type { ActivityReportId } from "@/lib/ids"
import { viaLabelOf } from "@/lib/missions/mission-view"
import { createInvoiceAction, updateInvoiceAction } from "@/server/actions/invoices"
import { initialInvoiceFormState } from "@/server/actions/invoices.types"
import type {
  AdminInvoice,
  AdminReportToInvoice,
  InvoiceFormContext,
} from "@/server/queries/comptabilite"

interface Props {
  // null : création.
  invoice: AdminInvoice | null
  context: InvoiceFormContext
  // CRA imposé par la ligne ou l'écran qui ouvre le formulaire.
  lockedReportId?: ActivityReportId
  open?: boolean
  onOpenChange?: (open: boolean) => void
  trigger?: ReactNode
}

export function InvoiceFormDialog({
  open,
  onOpenChange,
  // Défaut posé ici : un élément rendu par un Server Component ne porte pas sûrement le déclencheur Radix.
  trigger = <NewInvoiceTrigger />,
  ...form
}: Props) {
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} trigger={trigger}>
      {(onDone) => <InvoiceForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

function partiesLabel(companies: Pick<AdminInvoice, "client" | "contractor">): string {
  const { main, intermediary } = invoiceCompanies(companies)
  return [main.name, viaLabelOf(intermediary?.name ?? null)].filter(Boolean).join(" ")
}

const reportLabel = (report: AdminReportToInvoice): string =>
  [
    partiesLabel(report),
    formatMonthYear(report.month),
    formatInvoiceQuantity(report.workedDays, "JOUR"),
  ].join(" · ")

// Un CRA déjà choisi se lit dans la description, comme le client d'un chantier ou d'un signal, pas dans un champ figé.
function formDescription(
  invoice: AdminInvoice | null,
  lockedReport: AdminReportToInvoice | undefined,
): string {
  if (invoice) {
    return `Modifier la facture de ${formatMonthYear(invoice.month)} pour ${partiesLabel(invoice)}.`
  }
  if (lockedReport) {
    const days = formatInvoiceQuantity(lockedReport.workedDays, "JOUR")
    return `Facturer le CRA de ${formatMonthYear(lockedReport.month)} (${days}) pour ${partiesLabel(lockedReport)}.`
  }
  return "Enregistrer la facture Indy d'un CRA."
}

type FormProps = Pick<Props, "invoice" | "context" | "lockedReportId"> & { onDone: () => void }

function InvoiceForm({ invoice, context, lockedReportId, onDone }: FormProps) {
  const formId = useId()
  // Figé à l'ouverture : la revalidation qui suit l'enregistrement retire le CRA facturé de la liste.
  const [{ reports, defaultVatRateBp }] = useState(context)
  const [reportId, setReportId] = useState<ActivityReportId | null>(lockedReportId ?? null)
  const [reportMissing, setReportMissing] = useState(false)
  const report = reports.find((candidate) => candidate.id === reportId)
  const [value, setValue] = useState(() => initialValue(invoice, report))
  const [file, setFile] = useState<File | null>(null)

  const [state, submitAction, pending] = useActionState(
    invoice ? updateInvoiceAction : createInvoiceAction,
    initialInvoiceFormState,
  )

  useSaveFeedback(state, {
    saved: invoice ? "Facture mise à jour" : "Facture créée",
    onSaved: onDone,
    messages: { opportunity_not_accepted: "Cette opportunité n'est plus acceptée" },
    gone: { code: "invoice_not_found", toast: "Cette facture a été supprimée" },
  })

  // Sans CRA choisi, la soumission est arrêtée ici. L'input file n'a pas de name : le fichier est posé ici.
  const handleSubmit = useFormActionSubmit(submitAction, (formData) => {
    if (invoice === null && report === undefined) {
      setReportMissing(true)
      return false
    }
    if (file) formData.set("file", file)
    return true
  })

  function chooseReport(next: string | null) {
    const chosen = reports.find((candidate) => candidate.id === next)
    setReportId(chosen?.id ?? null)
    setReportMissing(false)
    setValue((current) => ({
      ...current,
      quantity: quantityOf(current.unit, invoice, chosen),
      dailyRate: chosen ? String(chosen.dailyRate) : "",
    }))
  }

  const unavailable = invoice ? null : unavailableReason(reports, lockedReportId)
  // Sans champ où poser l'erreur, le refus d'un CRA déjà choisi s'annonce en tête du formulaire.
  const chosen = invoice !== null || lockedReportId !== undefined
  const notice = unavailable ?? (chosen ? state.errors.activityReportId?.[0] : undefined)

  function reportField() {
    if (notice) {
      return (
        <Alert variant="warning" className="sm:col-span-2">
          <AlertTitle>{notice}</AlertTitle>
        </Alert>
      )
    }
    if (chosen) return null
    return (
      <div className="sm:col-span-2">
        <SingleSelectCombobox
          id={`${formId}-activityReportId`}
          name="activityReportId"
          label="CRA à facturer"
          options={reports.map((candidate) => ({
            value: candidate.id,
            label: reportLabel(candidate),
          }))}
          value={report?.id ?? null}
          onChange={chooseReport}
          modal
          placeholder="Choisir un CRA"
          searchPlaceholder="Chercher un CRA"
          emptyMessage="Aucun CRA ne correspond."
          help={
            report ? `Facturé à ${report.contractor.name}, phase ${report.phaseLabel}` : undefined
          }
          errors={reportMissing ? ["Choisir un CRA"] : state.errors.activityReportId}
        />
      </div>
    )
  }

  return (
    <FormDialogForm
      title={invoice ? `Modifier ${invoice.number}` : "Nouvelle facture"}
      description={formDescription(invoice, lockedReportId ? report : undefined)}
      pending={pending}
      onSubmit={handleSubmit}
      submit={{ disabled: unavailable !== null }}
    >
      <RecordVersionField record={invoice} />
      {invoice ? <input type="hidden" name="id" value={invoice.id} /> : null}
      {!invoice && lockedReportId ? (
        <input type="hidden" name="activityReportId" value={lockedReportId} />
      ) : null}

      {reportField()}
      <InvoiceFields
        idPrefix={formId}
        invoice={invoice}
        defaultVatRateBp={defaultVatRateBp}
        value={value}
        file={file}
        onChange={setValue}
        onUnitChange={(unit) => {
          // Une autre unité vide la quantité, que le serveur exige avec elle.
          setValue({ ...value, unit, quantity: quantityOf(unit, invoice, report) })
        }}
        onFileSelect={setFile}
        errors={state.errors}
      />
    </FormDialogForm>
  )
}
