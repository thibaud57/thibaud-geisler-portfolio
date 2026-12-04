"use client"

import { useState, useTransition, type SubmitEvent } from "react"
import { useRouter } from "next/navigation"
import { Plus, Search } from "lucide-react"
import { z } from "zod"

import { useLaunchJob } from "@/components/features/admin/agents/use-launch-job"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { SCROLLING_DIALOG_CLASS } from "@/components/features/admin/form/FormDialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { ADMIN_LEADS_PATH } from "@/lib/admin/routes"
import { createIdempotencyKeys, type IdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { LEAD_FIELD_LABELS } from "@/lib/crm/leads"
import { addLeadSchema } from "@/lib/schemas/agent-job"
import { launchAddLead } from "@/server/actions/agent-jobs"

const DESCRIPTION =
  "Rechercher et créer lance un job : fiche entreprise, signaux et critères, une question si besoin, puis un récap avant d'écrire."

type FieldErrors = Partial<Record<"name" | "company", string[]>>

/** Bouton d'en-tête « Nouveau lead » et sa modale : créer à vide, ou lancer le job qui cherche et propose le lead. */
export function AddLeadDialog() {
  const [open, setOpen] = useState(false)
  // Une clé par demande, gardée jusqu'à son succès : la modale se démonte à la fermeture, pas la mémoire des essais.
  const [launchKeys] = useState(createIdempotencyKeys)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden data-icon="inline-start" />
          Nouveau lead
        </Button>
      </DialogTrigger>
      <DialogContent className={SCROLLING_DIALOG_CLASS}>
        <AddLeadForm
          launchKeys={launchKeys}
          onLaunched={() => {
            setOpen(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

interface FormProps {
  launchKeys: IdempotencyKeys
  onLaunched: () => void
}

// Monté à chaque ouverture (le contenu de la modale se démonte à la fermeture) : le formulaire repart vide.
function AddLeadForm({ launchKeys, onLaunched }: FormProps) {
  const router = useRouter()
  const launchAndFollow = useLaunchJob(launchKeys)
  const [pending, startTransition] = useTransition()
  const [name, setName] = useState("")
  const [company, setCompany] = useState("")
  const [errors, setErrors] = useState<FieldErrors>({})

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    // L'événement synthétique remonte à travers les portails : une page qui porterait un formulaire le soumettrait aussi.
    event.stopPropagation()

    const parsed = addLeadSchema.safeParse({ name, company })
    if (!parsed.success) {
      setErrors(z.flattenError(parsed.error).fieldErrors)
      return
    }
    setErrors({})

    const lead = parsed.data
    const scope = JSON.stringify(lead)
    const target = lead.name === null ? lead.company : `${lead.name} · ${lead.company}`

    startTransition(async () => {
      const launched = await launchAndFollow({
        job: "ADD_LEAD",
        scope,
        target,
        run: (idempotencyKey) => launchAddLead(lead, idempotencyKey),
      })
      if (launched) onLaunched()
    })
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-col gap-4">
      <DialogHeader className="shrink-0">
        <DialogTitle>Nouveau lead</DialogTitle>
        <DialogDescription>{DESCRIPTION}</DialogDescription>
      </DialogHeader>
      <DialogBody className="grid gap-4 sm:grid-cols-2">
        <FieldInput
          id="add-lead-name"
          label="Nom"
          placeholder="Jane Doe"
          value={name}
          onChange={(event) => {
            setName(event.target.value)
          }}
          errors={errors.name}
        />
        <FieldInput
          id="add-lead-company"
          label={LEAD_FIELD_LABELS.company}
          placeholder="Acme"
          value={company}
          onChange={(event) => {
            setCompany(event.target.value)
          }}
          errors={errors.company}
        />
      </DialogBody>
      <DialogFooter className="shrink-0">
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Annuler
          </Button>
        </DialogClose>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            router.push(`${ADMIN_LEADS_PATH}/nouveau`)
          }}
        >
          Créer vide
        </Button>
        <Button type="submit" disabled={pending}>
          <Search aria-hidden data-icon="inline-start" />
          Rechercher et créer
        </Button>
      </DialogFooter>
    </form>
  )
}
