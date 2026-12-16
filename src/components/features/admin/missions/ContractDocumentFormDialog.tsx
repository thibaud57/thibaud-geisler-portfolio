"use client"

import { useActionState, useId, useState } from "react"
import { Upload } from "lucide-react"

import { CompanyCombobox } from "@/components/features/admin/form/CompanyCombobox"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import {
  ContractDocumentFields,
  contractDocumentValueOf,
} from "@/components/features/admin/missions/ContractDocumentFields"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { contractDocumentLabel } from "@/lib/missions/mission-view"
import {
  createContractDocumentAction,
  updateContractDocumentAction,
} from "@/server/actions/contract-documents"
import { initialContractDocumentFormState } from "@/server/actions/contract-documents.types"
import type { CompanyOption } from "@/server/queries/companies"
import type { ClientMissionDocument } from "@/server/queries/missions"

interface Props {
  // null : création.
  document: ClientMissionDocument | null
  // Les entreprises de la mission : une pièce n'est déposée que chez l'une d'elles.
  companies: readonly CompanyOption[]
}

export function ContractDocumentFormDialog({ document, companies }: Props) {
  return (
    <FormDialog
      trigger={
        document ? (
          <EditRowButton label={`Modifier ${contractDocumentLabel(document)}`} />
        ) : (
          <Button type="button" variant="outline" size="sm">
            <Upload aria-hidden data-icon="inline-start" />
            <CompactLabel>Nouvelle pièce</CompactLabel>
          </Button>
        )
      }
    >
      {(onDone) => (
        <ContractDocumentForm document={document} companies={companies} onDone={onDone} />
      )}
    </FormDialog>
  )
}

function ContractDocumentForm({ document, companies, onDone }: Props & { onDone: () => void }) {
  const formId = useId()
  const [companyId, setCompanyId] = useState<string | null>(null)
  const [companyMissing, setCompanyMissing] = useState(false)
  const [block, setBlock] = useState(() => contractDocumentValueOf(document))
  const [file, setFile] = useState<File | null>(null)

  // Sans entreprise choisie (création), la soumission est arrêtée avant l'action : l'identifiant vide ne part jamais.
  const formAction = document
    ? updateContractDocumentAction.bind(null, document.id)
    : createContractDocumentAction.bind(null, companyId ?? "")
  const [state, submitAction, pending] = useActionState(
    formAction,
    initialContractDocumentFormState,
  )

  useSaveFeedback(state, {
    saved: document ? "Pièce mise à jour" : "Pièce créée",
    onSaved: onDone,
    messages: { company_not_found: "Cette entreprise n'existe plus" },
    gone: { code: "contract_document_not_found", toast: "Cette pièce a été supprimée" },
  })

  // L'input file n'a pas de name : le fichier de l'état React est posé ici.
  const handleSubmit = useFormActionSubmit(submitAction, (formData) => {
    if (document === null && companyId === null) {
      setCompanyMissing(true)
      return false
    }
    if (file) formData.set("file", file)
    return true
  })

  return (
    <FormDialogForm
      title={document ? `Modifier ${contractDocumentLabel(document)}` : "Nouvelle pièce"}
      description={
        document
          ? "Modifier les informations de cette pièce."
          : "Déposer une pièce contractuelle d'une entreprise de la mission."
      }
      pending={pending}
      onSubmit={handleSubmit}
      submit={{ icon: Upload }}
    >
      <RecordVersionField record={document} />

      <div className="sm:col-span-2">
        {document ? (
          // Une pièce reste chez son entreprise : la changer fausserait les phases qui la pointent. L'action de mise à jour ne lit pas l'entreprise.
          <FieldInput
            id={`${formId}-companyId`}
            label="Entreprise"
            value={document.companyName}
            disabled
            errors={undefined}
          />
        ) : (
          <CompanyCombobox
            id={`${formId}-companyId`}
            label="Entreprise"
            options={companies}
            value={companyId}
            onChange={(next) => {
              setCompanyId(next)
              setCompanyMissing(false)
            }}
            nullable={false}
            errors={companyMissing ? ["Choisir une entreprise"] : undefined}
          />
        )}
      </div>
      <ContractDocumentFields
        idPrefix={`${formId}-fields`}
        value={block}
        file={file}
        currentFileName={document?.fileName ?? null}
        onChange={setBlock}
        onFileSelect={setFile}
        errors={state.errors}
      />
    </FormDialogForm>
  )
}
