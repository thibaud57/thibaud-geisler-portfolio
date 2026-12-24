"use client"

import { useState, useTransition } from "react"
import { Eraser } from "lucide-react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/features/admin/form/ConfirmDialog"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"

import { personDisplayName, type PersonRef } from "@/lib/crm/persons"
import { erasePersonExchanges } from "@/server/actions/persons"
import { ERASE_EXCHANGES_ERROR_TOASTS } from "@/lib/admin/toasts"

interface Props {
  person: PersonRef
}

export function ErasePersonExchangesDialog({ person }: Props) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const name = personDisplayName(person)

  function handleConfirm() {
    startTransition(async () => {
      const result = await erasePersonExchanges(person.id)
      setOpen(false)
      if (result.ok) {
        toast.success("Échanges effacés")
      } else {
        toast.error(ERASE_EXCHANGES_ERROR_TOASTS[result.message])
      }
    })
  }

  return (
    <ConfirmDialog
      trigger={
        <RowActionButton aria-label={`Effacer les échanges de ${name}`}>
          <Eraser className="size-4" />
        </RowActionButton>
      }
      open={open}
      onOpenChange={setOpen}
      title={`Effacer les échanges de « ${name} » ?`}
      description="Les actions de cette personne sont supprimées définitivement, ainsi que sa présence dans ses entretiens. Action irréversible."
      confirmLabel={pending ? "Effacement..." : "Effacer"}
      confirmDisabled={pending}
      onConfirm={handleConfirm}
    />
  )
}
