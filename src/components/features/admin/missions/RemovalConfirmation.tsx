import { Button } from "@/components/ui/button"

interface Props {
  message: string
  confirmLabel: string
  deleting: boolean
  onCancel: () => void
  onConfirm: () => void
}

// Contenu d'un popover de confirmation : le conteneur donne l'espacement.
export function RemovalConfirmation({
  message,
  confirmLabel,
  deleting,
  onCancel,
  onConfirm,
}: Props) {
  return (
    <>
      <p>{message}</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Annuler
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={deleting}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </>
  )
}
