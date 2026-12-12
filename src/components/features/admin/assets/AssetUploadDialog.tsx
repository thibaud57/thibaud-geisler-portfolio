"use client"

import { useActionState, useId, useState, type ChangeEvent, type DragEvent } from "react"
import { Upload } from "lucide-react"

import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { SelectField } from "@/components/features/admin/form/SelectField"
import { SingleSelectCombobox } from "@/components/features/admin/form/SingleSelectCombobox"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { FormField } from "@/components/ui/form-field"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { CONTENT_TYPE_MAP } from "@/lib/asset-content-types"
import {
  type AssetKeyInput,
  buildAssetKey,
  COMPANY_LOGO_FOLDER,
  FOLDERS_WITHOUT_SLUG,
  type FolderWithoutSlug,
  isOverwritableAssetKey,
  MAX_ASSET_BYTES,
  MAX_ASSET_MEBIBYTES,
  projectAssetFolder,
} from "@/lib/asset-keys"
import { uploadAsset } from "@/server/actions/assets"
import { initialAssetFormState } from "@/server/actions/assets.types"
import type { AssetFormMessage } from "@/server/actions/assets.types"
import type { ProjectAssetTarget } from "@/server/queries/projects"

// Capitalisation d'affichage seulement : la liste des extensions acceptées reste dérivée de
// CONTENT_TYPE_MAP, une extension oubliée ici retombe sur sa forme majuscule brute.
const EXTENSION_LABELS: Record<string, string> = {
  png: "PNG",
  jpg: "JPG",
  jpeg: "JPG",
  webp: "WebP",
  svg: "SVG",
  pdf: "PDF",
}

function buildAcceptedExtensionsLabel(): string {
  const labels = new Set(
    Object.keys(CONTENT_TYPE_MAP).map(
      (extension) => EXTENSION_LABELS[extension] ?? extension.toUpperCase(),
    ),
  )
  return new Intl.ListFormat("fr", { type: "disjunction" }).format(labels)
}

const ACCEPTED_EXTENSIONS_LABEL = buildAcceptedExtensionsLabel()
const FILE_ACCEPT = Object.keys(CONTENT_TYPE_MAP)
  .map((extension) => `.${extension}`)
  .join(",")

const OVERSIZED_MESSAGE = `Fichier trop volumineux (${MAX_ASSET_MEBIBYTES} Mo maximum).`

const FILE_EXISTS_MESSAGE = "Un fichier porte déjà ce nom : renommez-le."

const FILE_MESSAGE_LABELS: Record<Exclude<AssetFormMessage, "unknown_error">, string> = {
  file_too_large: OVERSIZED_MESSAGE,
  file_empty: "Choisissez un fichier à déposer.",
  file_type_mismatch: "Le type du fichier ne correspond pas à son extension.",
  file_exists: FILE_EXISTS_MESSAGE,
}

type Target = "project" | "company" | "site"

const TARGETS: readonly Target[] = ["project", "company", "site"]

const TARGET_LABELS: Record<Target, string> = {
  project: "Projet",
  company: "Entreprise",
  site: "Site",
}

const SITE_FOLDER_LABELS: Record<FolderWithoutSlug, string> = {
  branding: "Identité du site (logos, portrait)",
  "documents/cv": "CV",
}

interface Targets {
  existingKeys: readonly string[]
  projects: readonly ProjectAssetTarget[]
  companies: readonly { id: string; name: string; slug: string }[]
}

export function AssetUploadDialog(targets: Targets) {
  return (
    <FormDialog
      trigger={
        <Button>
          <Upload aria-hidden data-icon="inline-start" />
          <CompactLabel>Déposer un fichier</CompactLabel>
        </Button>
      }
    >
      {(onDone) => <UploadForm {...targets} onDone={onDone} />}
    </FormDialog>
  )
}

function UploadForm({
  existingKeys,
  projects,
  companies,
  onDone,
}: Targets & { onDone: () => void }) {
  const formId = useId()
  const [state, formAction, pending] = useActionState(uploadAsset, initialAssetFormState)

  const [target, setTarget] = useState<Target>("project")
  const [projectId, setProjectId] = useState<string | null>(null)
  const [companyId, setCompanyId] = useState<string | null>(null)
  const [siteFolder, setSiteFolder] = useState<FolderWithoutSlug | null>(null)
  const [filename, setFilename] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [overwriteAckKey, setOverwriteAckKey] = useState<string | null>(null)

  const project = projects.find((candidate) => candidate.id === projectId)
  const company = companies.find((candidate) => candidate.id === companyId)
  const normalizedFilename = filename.trim().toLowerCase()

  // Le dossier et le slug se déduisent de la fiche choisie.
  function locationOf(name: string): AssetKeyInput | null {
    if (target === "project")
      return project
        ? { folder: projectAssetFolder(project.type), slug: project.slug, filename: name }
        : null
    if (target === "company")
      return company ? { folder: COMPANY_LOGO_FOLDER, slug: company.slug, filename: name } : null
    return siteFolder ? { folder: siteFolder, filename: name } : null
  }
  const location = locationOf(normalizedFilename)

  function selectFile(selected: File) {
    // Seul un nom repris d'un fichier précédent se remplace : un nom saisi à la main survit.
    if (!filename || filename === file?.name.toLowerCase()) setFilename(selected.name.toLowerCase())
    setFile(selected)
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0]
    if (selected) selectFile(selected)
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    const selected = event.dataTransfer.files[0]
    if (selected) selectFile(selected)
  }

  const predictedKey = location && normalizedFilename !== "" ? buildAssetKey(location) : null
  const isExisting = predictedKey !== null && existingKeys.includes(predictedKey)
  // Seule une clé servie sans le cache d'un an s'écrase : tout autre fichier existant se renomme.
  const isOverwrite = isExisting && isOverwritableAssetKey(predictedKey)
  const isNameTaken = isExisting && !isOverwrite
  // Ajustement pendant le rendu (pas un useEffect) : une confirmation ne doit pas survivre à un
  // changement de la clé visée (autre fiche ou nom de fichier).
  if (overwriteAckKey !== null && overwriteAckKey !== predictedKey) setOverwriteAckKey(null)
  const overwriteAcknowledged = predictedKey !== null && overwriteAckKey === predictedKey
  const isBlocked = isNameTaken || (isOverwrite && !overwriteAcknowledged)

  const oversizedMessage = file && file.size > MAX_ASSET_BYTES ? OVERSIZED_MESSAGE : null
  const fileMessage =
    state.ok === false && state.message !== null && state.message !== "unknown_error"
      ? FILE_MESSAGE_LABELS[state.message]
      : undefined
  const locationErrors = [...(state.errors.folder ?? []), ...(state.errors.slug ?? [])]

  useSaveFeedback(state, { saved: "Fichier déposé", onSaved: onDone })

  const handleSubmit = useFormActionSubmit(formAction, (formData) => {
    if (oversizedMessage) return false
    if (isBlocked) return false
    // L'input file n'a pas de name : seul l'état React porte le fichier (drop ou dialogue), posé ici.
    if (file) formData.set("file", file)
    return true
  })

  return (
    <FormDialogForm
      title="Déposer un fichier"
      description={`Écrit dans le bucket correspondant à l'emplacement choisi. ${MAX_ASSET_MEBIBYTES} Mo maximum.`}
      pending={pending}
      onSubmit={handleSubmit}
      submit={{
        label: "Déposer",
        pendingLabel: "Envoi...",
        icon: Upload,
        disabled: oversizedMessage !== null || isBlocked,
      }}
    >
      <input type="hidden" name="folder" value={location?.folder ?? ""} />
      <input
        type="hidden"
        name="slug"
        value={location && "slug" in location ? location.slug : ""}
      />
      <div className="sm:col-span-2">
        <FormField id={`${formId}-target`} label="Pour">
          <Tabs
            value={target}
            onValueChange={(value) => {
              const next = TARGETS.find((candidate) => candidate === value)
              if (next) setTarget(next)
            }}
          >
            <TabsList id={`${formId}-target`}>
              {TARGETS.map((key) => (
                <TabsTrigger key={key} value={key}>
                  {TARGET_LABELS[key]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </FormField>
      </div>

      {target === "project" ? (
        <SingleSelectCombobox
          id={`${formId}-project`}
          label="Projet"
          options={projects.map((candidate) => ({
            value: candidate.id,
            label: candidate.titleFr,
            secondary: candidate.slug,
          }))}
          value={projectId}
          onChange={setProjectId}
          modal
          placeholder="Choisir un projet"
          searchPlaceholder="Rechercher un projet"
          emptyMessage="Aucun projet"
          errors={locationErrors}
        />
      ) : target === "company" ? (
        <SingleSelectCombobox
          id={`${formId}-company`}
          label="Entreprise"
          options={companies.map((candidate) => ({
            value: candidate.id,
            label: candidate.name,
            secondary: candidate.slug,
          }))}
          value={companyId}
          onChange={setCompanyId}
          modal
          placeholder="Choisir une entreprise"
          searchPlaceholder="Rechercher une entreprise"
          emptyMessage="Aucune entreprise"
          errors={locationErrors}
        />
      ) : (
        <SelectField
          id={`${formId}-site`}
          name="siteFolder"
          label="Emplacement"
          options={FOLDERS_WITHOUT_SLUG}
          labels={SITE_FOLDER_LABELS}
          value={siteFolder}
          onValueChange={setSiteFolder}
          placeholder="Choisir un emplacement"
          errors={locationErrors}
        />
      )}
      <FieldInput
        id={`${formId}-filename`}
        name="filename"
        label="Nom du fichier"
        value={filename}
        onChange={(event) => {
          setFilename(event.target.value)
        }}
        placeholder="cover.webp"
        errors={state.errors.filename}
      />
      {predictedKey ? (
        <p className="font-mono text-xs text-muted-foreground sm:col-span-2">→ {predictedKey}</p>
      ) : null}

      <div className="flex flex-col gap-2 sm:col-span-2">
        <label
          htmlFor={`${formId}-file`}
          onDragOver={(event) => {
            event.preventDefault()
          }}
          onDrop={handleDrop}
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted p-8 text-center hover:border-primary"
        >
          <Upload aria-hidden className="size-6 text-muted-foreground" />
          <span className="text-sm">
            {file ? file.name : "Glisser un fichier ici, ou cliquer pour choisir"}
          </span>
          <span className="text-xs text-muted-foreground">
            {ACCEPTED_EXTENSIONS_LABEL} · {MAX_ASSET_MEBIBYTES} Mo maximum
          </span>
          <input
            id={`${formId}-file`}
            type="file"
            accept={FILE_ACCEPT}
            className="sr-only"
            onChange={handleFileInputChange}
          />
        </label>
        {oversizedMessage ? <p className="text-sm text-destructive">{oversizedMessage}</p> : null}
        {!oversizedMessage && fileMessage ? (
          <p className="text-sm text-destructive">{fileMessage}</p>
        ) : null}
      </div>

      {isNameTaken ? (
        <p className="text-sm text-destructive sm:col-span-2">{FILE_EXISTS_MESSAGE}</p>
      ) : null}

      {isOverwrite ? (
        <div className="flex flex-col gap-2 sm:col-span-2">
          <p className="text-sm text-destructive">
            Un fichier existe déjà à cet emplacement. Le déposer l&apos;écrasera définitivement.
          </p>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={overwriteAcknowledged}
              onCheckedChange={(checked) => {
                setOverwriteAckKey(checked === true ? predictedKey : null)
              }}
            />
            <span>Je confirme vouloir écraser ce fichier.</span>
          </label>
        </div>
      ) : null}
    </FormDialogForm>
  )
}
