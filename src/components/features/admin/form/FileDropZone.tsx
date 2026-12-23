"use client"

import type { ChangeEvent, DragEvent } from "react"
import { Upload } from "lucide-react"

interface Props {
  id: string
  accept: string
  hint: string
  // Fichier déjà enregistré, que le nouveau dépôt remplace.
  currentFileName?: string | null | undefined
  file: File | null
  onSelect: (file: File) => void
  errors?: readonly string[]
}

// L'input file n'a pas de `name` : le formulaire parent pose le fichier dans son FormData sous
// `file` au submit, que le fichier vienne du dépôt ou du sélecteur natif.
export function FileDropZone({ id, accept, hint, currentFileName, file, onSelect, errors }: Props) {
  const error = errors?.[0]

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0]
    if (selected) onSelect(selected)
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    const selected = event.dataTransfer.files[0]
    if (selected) onSelect(selected)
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
        <span className="text-sm">
          {file ? file.name : "Glisser un fichier ici, ou cliquer pour choisir"}
        </span>
        <span className="text-xs text-muted-foreground">
          {currentFileName ? `Fichier actuel : ${currentFileName} · ${hint}` : hint}
        </span>
        <input
          id={id}
          type="file"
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
