"use client"

import { useActionState, useId, useState } from "react"
import { Plus } from "lucide-react"

import { CompanyCombobox } from "@/components/features/admin/form/CompanyCombobox"
import { DateField } from "@/components/features/admin/form/DateField"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { SingleSelectCombobox } from "@/components/features/admin/form/SingleSelectCombobox"
import {
  ContractDocumentFields,
  contractDocumentValueOf,
} from "@/components/features/admin/missions/ContractDocumentFields"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { dateOnlyToLocal } from "@/lib/date-time"
import type { CompanyId, OpportunityId } from "@/lib/ids"
import { CONTRACT_DOCUMENT_KIND_ICONS } from "@/lib/missions/contract-documents"
import { contractDocumentSummary } from "@/lib/missions/mission-view"
import { PHASE_FIELD_LABELS as LABELS } from "@/lib/missions/phases"
import { createMissionPhaseAction, updateMissionPhaseAction } from "@/server/actions/mission-phases"
import { initialPhaseFormState } from "@/server/actions/mission-phases.types"
import type { CompanyOption } from "@/server/queries/companies"
import type { ClientMissionPhase, ClientMissionDocument } from "@/server/queries/missions"

// Valeur de l'option « Déposer une nouvelle pièce » : les pièces existantes portent leur uuid.
const NEW_DOCUMENT_VALUE = "new"

interface Props {
  clientName: string
  opportunityId: OpportunityId
  proposedContractorId: CompanyId | null
  // null : création.
  phase: ClientMissionPhase | null
  documents: readonly ClientMissionDocument[]
  companies: readonly CompanyOption[]
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function PhaseFormDialog({ open, onOpenChange, phase, ...form }: Props) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      trigger={
        open === undefined ? (
          phase ? (
            <EditRowButton label={`Modifier ${phase.label}`} />
          ) : (
            <Button type="button" variant="outline" size="sm">
              <Plus aria-hidden data-icon="inline-start" />
              <CompactLabel>Nouvelle phase</CompactLabel>
            </Button>
          )
        ) : undefined
      }
    >
      {(onDone) => <PhaseForm phase={phase} {...form} onDone={onDone} />}
    </FormDialog>
  )
}

function PhaseForm({
  clientName,
  opportunityId,
  proposedContractorId,
  phase,
  documents,
  companies,
  onDone,
}: Omit<Props, "open" | "onOpenChange"> & { onDone: () => void }) {
  const formId = useId()
  const formAction = phase
    ? updateMissionPhaseAction.bind(null, phase.id)
    : createMissionPhaseAction.bind(null, opportunityId)
  const [state, submitAction, pending] = useActionState(formAction, initialPhaseFormState)

  const [contractorId, setContractorId] = useState<string | null>(
    phase?.contractor.id ?? proposedContractorId,
  )
  const [startDate, setStartDate] = useState<Date | undefined>(
    phase ? dateOnlyToLocal(phase.startDate) : undefined,
  )
  const [endDate, setEndDate] = useState<Date | undefined>(
    phase ? dateOnlyToLocal(phase.endDate) : undefined,
  )

  const initialDocument = documents.find((document) => document.id === phase?.document?.id)
  // null : aucune pièce ; NEW_DOCUMENT_VALUE : à déposer ; sinon l'uuid d'une pièce du cocontractant.
  const [documentValue, setDocumentValue] = useState<string | null>(initialDocument?.id ?? null)
  const [block, setBlock] = useState(() => contractDocumentValueOf(initialDocument))
  const [file, setFile] = useState<File | null>(null)

  const existingDocument = documents.find((document) => document.id === documentValue)
  const documentMode =
    documentValue === null ? "none" : documentValue === NEW_DOCUMENT_VALUE ? "new" : "existing"

  function chooseDocument(next: string | null) {
    setDocumentValue(next)
    setBlock(contractDocumentValueOf(documents.find((document) => document.id === next)))
    setFile(null)
  }

  function chooseContractor(next: string | null) {
    if (next === contractorId) return
    setContractorId(next)
    // Une pièce appartient à un seul cocontractant.
    chooseDocument(null)
  }

  const documentOptions = [
    ...documents
      .filter((document) => document.companyId === contractorId)
      .map((document) => ({
        value: document.id,
        label: contractDocumentSummary(document),
        icon: CONTRACT_DOCUMENT_KIND_ICONS[document.kind] ?? undefined,
      })),
    { value: NEW_DOCUMENT_VALUE, label: "Déposer une nouvelle pièce" },
  ]

  useSaveFeedback(state, {
    saved: phase ? "Phase mise à jour" : "Phase créée",
    onSaved: onDone,
    messages: { opportunity_not_accepted: "Cette opportunité n'est plus acceptée" },
    gone: phase
      ? { code: "mission_phase_not_found", toast: "Cette phase a été supprimée" }
      : { code: "opportunity_not_found", toast: "Cette mission n'existe plus" },
  })

  // L'input file n'a pas de name : le fichier de l'état React est posé ici.
  const handleSubmit = useFormActionSubmit(submitAction, (formData) => {
    if (file) formData.set("file", file)
    return true
  })

  return (
    <FormDialogForm
      title={phase ? `Modifier ${phase.label}` : "Nouvelle phase contractuelle"}
      description={
        phase
          ? "Modifier les informations de cette phase."
          : `Créer une phase contractuelle pour ${clientName}.`
      }
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={phase} />
      <input type="hidden" name="documentMode" value={documentMode} />
      <input type="hidden" name="documentId" value={existingDocument?.id ?? ""} />
      <input type="hidden" name="documentVersion" value={existingDocument?.version ?? ""} />

      <FieldInput
        id={`${formId}-label`}
        name="label"
        label={LABELS.label}
        defaultValue={phase?.label ?? ""}
        placeholder="Mission 2"
        errors={state.errors.label}
      />
      <CompanyCombobox
        id={`${formId}-contractorId`}
        name="contractorId"
        label={LABELS.contractorId}
        options={companies}
        value={contractorId}
        onChange={chooseContractor}
        nullable={false}
        errors={state.errors.contractorId}
      />
      <DateField
        id={`${formId}-startDate`}
        name="startDate"
        label={LABELS.startDate}
        value={startDate}
        onChange={setStartDate}
        placeholder="Choisir une date"
        errors={state.errors.startDate}
      />
      <DateField
        id={`${formId}-endDate`}
        name="endDate"
        label={LABELS.endDate}
        value={endDate}
        onChange={setEndDate}
        placeholder="Choisir une date"
        errors={state.errors.endDate}
      />
      <NumberField
        id={`${formId}-soldDays`}
        name="soldDays"
        label={LABELS.soldDays}
        decimal
        min={0}
        step={0.5}
        defaultValue={phase?.soldDays}
        placeholder="55"
        errors={state.errors.soldDays}
      />
      <NumberField
        id={`${formId}-dailyRate`}
        name="dailyRate"
        label={LABELS.dailyRate}
        min={0}
        step={10}
        defaultValue={phase?.dailyRate}
        placeholder="650"
        errors={state.errors.dailyRate}
      />

      <div className={documentMode === "none" ? "sm:col-span-2" : undefined}>
        <SingleSelectCombobox
          id={`${formId}-document`}
          label={LABELS.document}
          options={documentOptions}
          value={documentValue}
          onChange={chooseDocument}
          noneLabel="Aucune pièce"
          modal
          placeholder="Choisir une pièce"
          searchPlaceholder="Chercher une pièce"
          emptyMessage="Aucune pièce ne correspond."
          errors={state.errors.document}
        />
      </div>

      {documentMode === "none" ? null : (
        <ContractDocumentFields
          idPrefix={`${formId}-fields`}
          value={block}
          file={file}
          currentFileName={existingDocument?.fileName ?? null}
          onChange={setBlock}
          onFileSelect={setFile}
          errors={state.errors}
        />
      )}
    </FormDialogForm>
  )
}
