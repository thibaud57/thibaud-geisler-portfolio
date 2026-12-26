"use client"

import type { ChangeEvent, DragEvent } from "react"
import { Upload } from "lucide-react"

interface CommonProps {
  id: string
  accept: string
  hint: string
  errors?: readonly string[] | undefined
}

interface SingleFileProps extends CommonProps {
  multiple?: never
  // Fichier déjà enregistré, que le nouveau dépôt remplace.
  currentFileName?: string | null | undefined
  file: File | null
  onSelect: (file: File) => void
}

// La zone ne garde rien : elle remet chaque lot à l'appelant, qui tient la liste des fichiers.
interface MultipleFilesProps extends CommonProps {
  multiple: true
  onSelectMany: (files: readonly File[]) => void
}

type Props = SingleFileProps | MultipleFilesProps

// L'input file n'a pas de `name` : le formulaire parent pose le fichier dans son FormData sous
// `file` au submit, que le fichier vienne du dépôt ou du sélecteur natif.
export function FileDropZone(props: Props) {
  const { id, accept, hint, errors } = props
  const error = errors?.[0]
  const invite = props.multiple
    ? "Glisser des fichiers ici, ou cliquer pour choisir"
    : (props.file?.name ?? "Glisser un fichier ici, ou cliquer pour choisir")
  const currentFileName = props.multiple ? null : props.currentFileName

  function select(files: Iterable<File>) {
    const selected = Array.from(files)
    const [first] = selected
    if (first === undefined) return
    if (props.multiple) props.onSelectMany(selected)
    else props.onSelect(first)
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    select(event.target.files ?? [])
    // Vidé pour qu'un même fichier, retiré puis choisi de nouveau, redéclenche `change`
    if (props.multiple) event.target.value = ""
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    select(event.dataTransfer.files)
  }

  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={id}
        onDragOver={(event) => {
          event.preventDefault()
        }}
        onDrop={handleDrop}
        className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-muted p-8 text-center hover:border-primary has-focus-visible:border-primary"
      >
        <Upload aria-hidden className="size-6 text-muted-foreground" />
        <span className="text-sm">{invite}</span>
        <span className="text-xs text-muted-foreground">
          {currentFileName ? `Fichier actuel : ${currentFileName} · ${hint}` : hint}
        </span>
        <input
          id={id}
          type="file"
          multiple={props.multiple}
          accept={accept}
          className="sr-only"
          aria-invalid={error !== undefined}
          aria-describedby={`${id}-error`}
          onChange={handleInputChange}
        />
      </label>
      <p id={`${id}-error`} aria-live="polite" className="text-sm text-destructive empty:hidden">
        {error}
      </p>
    </div>
  )
}
