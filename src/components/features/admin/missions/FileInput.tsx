import type { Ref } from "react"

interface Props {
  ref: Ref<HTMLInputElement>
  accept: string
  label?: string
  onPick: (file: File) => void
}

// Caché : un bouton ou un item de menu l'ouvre par `ref.current.click()`.
export function FileInput({ ref, accept, label, onPick }: Props) {
  return (
    <input
      ref={ref}
      type="file"
      accept={accept}
      hidden
      aria-label={label}
      onChange={(event) => {
        const file = event.target.files?.[0]
        // Réinitialisé pour que le même fichier puisse être redéposé.
        event.target.value = ""
        if (file) onPick(file)
      }}
    />
  )
}
