"use client"

import { useState, useTransition } from "react"
import { UserX } from "lucide-react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/features/admin/form/ConfirmDialog"
import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"

import {
  OPTED_OUT_LABEL,
  optOutDeletesPerson,
  personDisplayName,
  type PersonRef,
} from "@/lib/crm/persons"
import { erasePersonExchanges, optOutPerson } from "@/server/actions/persons"
import { OPT_OUT_ERROR_TOASTS } from "@/lib/admin/toasts"

interface Props {
  person: PersonRef
  hasContactRole: boolean
  onDone: () => void
}

export function OptOutPersonDialog({ person, hasContactRole, onDone }: Props) {
  const [open, setOpen] = useState(false)
  const [eraseToo, setEraseToo] = useState(false)
  const [pending, startTransition] = useTransition()
  const deletesRecord = optOutDeletesPerson(person)

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (!next) setEraseToo(false)
  }

  function handleConfirm() {
    startTransition(async () => {
      const result = await optOutPerson(person.id)
      const erasure = result.ok && eraseToo ? await erasePersonExchanges(person.id) : null
      handleOpenChange(false)
      if (!result.ok) {
        toast.error(OPT_OUT_ERROR_TOASTS[result.message])
        return
      }
      if (deletesRecord) {
        toast.success("Fiche supprimée : rien ne permettait de reconnaître cette personne")
      } else if (erasure && !erasure.ok) {
        // L'opposition est actée même si l'effacement échoue : la fiche est déjà vidée, seul l'effacement est à rejouer.
        toast.error(
          "Opposition enregistrée, mais l'effacement des échanges a échoué : réessayez depuis Tous",
        )
      } else {
        toast.success("Personne passée en « ne plus contacter »")
      }
      onDone()
    })
  }

  return (
    <ConfirmDialog
      trigger={
        <Button type="button" variant="ghost" className="text-destructive">
          <UserX aria-hidden data-icon="inline-start" />
          <CompactLabel>{OPTED_OUT_LABEL}</CompactLabel>
        </Button>
      }
      open={open}
      onOpenChange={handleOpenChange}
      title={`Ne plus contacter « ${personDisplayName(person)} » ?`}
      description={
        <>
          {deletesRecord
            ? "Sans email ni lien LinkedIn, rien ne permettrait de reconnaître cette personne : sa fiche est supprimée."
            : "La fiche est vidée : seuls l'email, le lien LinkedIn et la date sont gardés, pour ne jamais recontacter cette personne. Ses signaux sont supprimés. Ses actions à faire sont supprimées et son dernier message en attente passe Refusé. Ses autres actions restent dans son historique, sans être réutilisées, sauf si elle en demande l'effacement."}
          {hasContactRole ? " La personne sort aussi de vos contacts." : ""} Action irréversible.
        </>
      }
      confirmLabel={pending ? "Enregistrement..." : OPTED_OUT_LABEL}
      confirmDisabled={pending}
      onConfirm={handleConfirm}
    >
      {deletesRecord ? null : (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={eraseToo}
            onCheckedChange={(checked) => {
              setEraseToo(checked === true)
            }}
          />
          <span>La personne demande aussi l&apos;effacement de nos échanges</span>
        </label>
      )}
    </ConfirmDialog>
  )
}
