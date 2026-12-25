"use client"

import { useActionState, useId, useState, type ReactNode } from "react"

import { CreateButton } from "@/components/features/admin/form/CreateButton"
import {
  PurchaseFields,
  type PurchaseValue,
} from "@/components/features/admin/comptabilite/achats/PurchaseFields"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { hundredths } from "@/lib/schemas/fields"
import { dateOnlyToLocal } from "@/lib/date-time"
import { createPurchaseAction, updatePurchaseAction } from "@/server/actions/purchases"
import { initialPurchaseFormState } from "@/server/actions/purchases.types"
import type { AdminPurchase, PurchasingData } from "@/server/queries/comptabilite"

interface Props {
  // null : création.
  purchase: AdminPurchase | null
  // null : franchise.
  vatLiableSince: Date | null
  expenseOptions: PurchasingData["expenseOptions"]
  open?: boolean
  onOpenChange?: (open: boolean) => void
  trigger?: ReactNode
}

export function PurchaseFormDialog({
  open,
  onOpenChange,
  // Défaut posé ici : un élément rendu par un Server Component ne porte pas sûrement le déclencheur Radix.
  trigger = <CreateButton label="Nouvel achat" />,
  ...form
}: Props) {
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} trigger={trigger}>
      {(onDone) => <PurchaseForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

function initialValue(purchase: AdminPurchase | null): PurchaseValue {
  if (purchase === null) {
    return {
      expenseId: null,
      category: "MATERIEL",
      vatKind: "FACTUREE",
      ht: "",
      vat: "",
      professionalShare: "100",
      issuedOn: undefined,
      paidOn: undefined,
    }
  }
  return {
    expenseId: purchase.expense?.id ?? null,
    category: purchase.category,
    vatKind: purchase.vatKind,
    ht: hundredths(purchase.htCents),
    vat: purchase.vatKind === "FACTUREE" ? hundredths(purchase.vatCents) : "",
    professionalShare: String(purchase.professionalShare),
    issuedOn: dateOnlyToLocal(purchase.issuedOn),
    paidOn: purchase.paidOn ? dateOnlyToLocal(purchase.paidOn) : undefined,
  }
}

type FormProps = Pick<Props, "purchase" | "vatLiableSince" | "expenseOptions"> & {
  onDone: () => void
}

function PurchaseForm({ purchase, vatLiableSince, expenseOptions, onDone }: FormProps) {
  const formId = useId()
  const [value, setValue] = useState(() => initialValue(purchase))
  const [file, setFile] = useState<File | null>(null)

  const [state, submitAction, pending] = useActionState(
    purchase ? updatePurchaseAction : createPurchaseAction,
    initialPurchaseFormState,
  )

  useSaveFeedback(state, {
    saved: purchase ? "Achat mis à jour" : "Achat créé",
    onSaved: onDone,
    gone: { code: "purchase_not_found", toast: "Cet achat a été supprimé" },
  })

  // L'input file n'a pas de name : le fichier est posé ici.
  const handleSubmit = useFormActionSubmit(submitAction, (formData) => {
    if (file) formData.set("file", file)
    return true
  })

  return (
    <FormDialogForm
      title={purchase ? `Modifier ${purchase.label}` : "Nouvel achat"}
      description={
        purchase
          ? `Modifier cet achat de ${purchase.supplier}.`
          : "Enregistrer une facture reçue pour l'activité."
      }
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={purchase} />
      {purchase ? <input type="hidden" name="id" value={purchase.id} /> : null}
      <PurchaseFields
        idPrefix={formId}
        purchase={purchase}
        vatLiableSince={vatLiableSince}
        expenseOptions={expenseOptions}
        value={value}
        file={file}
        onChange={setValue}
        onFileSelect={setFile}
        errors={state.errors}
      />
    </FormDialogForm>
  )
}
