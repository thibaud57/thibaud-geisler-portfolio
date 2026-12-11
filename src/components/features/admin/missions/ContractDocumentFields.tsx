import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FileDropZone } from "@/components/features/admin/form/FileDropZone"
import { OptionalDateField } from "@/components/features/admin/form/OptionalDateField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import type { ContractDocumentKind } from "@/generated/prisma/client"
import { acceptAttribute, acceptedFilesHint } from "@/lib/accepted-files"
import { MAX_ASSET_BYTES } from "@/lib/asset-keys"
import { dateOnlyToLocal } from "@/lib/date-time"
import {
  CONTRACT_DOCUMENT_FIELD_LABELS as LABELS,
  CONTRACT_DOCUMENT_KIND_ICONS,
  CONTRACT_DOCUMENT_KIND_LABELS,
  CONTRACT_DOCUMENT_KINDS,
} from "@/lib/missions/contract-documents"
import { MISSION_DOCUMENT_EXTENSIONS } from "@/lib/missions/document-files"

export interface ContractDocumentValue {
  kind: ContractDocumentKind | null
  reference: string
  signedAt: Date | undefined
}

export function contractDocumentValueOf(
  document:
    | { kind: ContractDocumentKind; reference: string | null; signedAt: Date | null }
    | null
    | undefined,
): ContractDocumentValue {
  return {
    kind: document?.kind ?? null,
    reference: document?.reference ?? "",
    signedAt: document?.signedAt ? dateOnlyToLocal(document.signedAt) : undefined,
  }
}

type FieldErrors = Partial<Record<keyof ContractDocumentValue | "file", readonly string[]>>

interface Props {
  idPrefix: string
  value: ContractDocumentValue
  file: File | null
  // Fichier déjà déposé d'une pièce existante, rappelé dans l'aide de la zone.
  currentFileName: string | null
  onChange: (value: ContractDocumentValue) => void
  onFileSelect: (file: File) => void
  errors: FieldErrors
}

const FILE_ACCEPT = acceptAttribute(MISSION_DOCUMENT_EXTENSIONS)
const FILE_HINT = acceptedFilesHint(MISSION_DOCUMENT_EXTENSIONS, MAX_ASSET_BYTES)

// Champs d'une pièce, rendus dans la grille du formulaire qui les porte.
export function ContractDocumentFields({
  idPrefix,
  value,
  file,
  currentFileName,
  onChange,
  onFileSelect,
  errors,
}: Props) {
  return (
    <>
      <SelectField
        id={`${idPrefix}-kind`}
        name="kind"
        label={LABELS.kind}
        options={CONTRACT_DOCUMENT_KINDS}
        labels={CONTRACT_DOCUMENT_KIND_LABELS}
        icons={CONTRACT_DOCUMENT_KIND_ICONS}
        value={value.kind}
        onValueChange={(kind) => {
          onChange({ ...value, kind })
        }}
        placeholder="Choisir un type"
        errors={errors.kind}
      />
      <FieldInput
        id={`${idPrefix}-reference`}
        name="reference"
        label={LABELS.reference}
        value={value.reference}
        onChange={(event) => {
          onChange({ ...value, reference: event.target.value })
        }}
        placeholder="BC-0001"
        errors={errors.reference}
      />
      <OptionalDateField
        id={`${idPrefix}-signedAt`}
        name="signedAt"
        label={LABELS.signedAt}
        value={value.signedAt}
        onChange={(signedAt) => {
          onChange({ ...value, signedAt })
        }}
        placeholder="Choisir une date"
        errors={errors.signedAt}
      />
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
