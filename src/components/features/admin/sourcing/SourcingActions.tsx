"use client"

import { useState, type ReactNode } from "react"
import { UserPlus, X } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { useSourcingSelection } from "@/components/features/admin/sourcing/SourcingSelection"
import { ADMIN_HEADER_ACTIONS_CLASS } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { launchedToastDescription } from "@/lib/agent-jobs/jobs"
import { dropCandidates, keepCandidates } from "@/server/actions/agent-jobs"
import type { KeepFailure } from "@/server/actions/agent-jobs.types"

const DROP_LABEL = "Écarter"
const KEEP_LABEL = "Garder la sélection"

// Un candidat disparu entre-temps n'a plus d'entreprise à nommer.
const MISSING_CANDIDATE_LABEL = "Candidat introuvable"

const failureLine = ({ companyName, message }: KeepFailure) =>
  `${companyName === "" ? MISSING_CANDIDATE_LABEL : companyName} : ${message}`

const plural = (count: number) => (count > 1 ? "s" : "")

function toastKept(launched: number, failures: readonly KeepFailure[]) {
  const failureLines = failures.map(failureLine)
  if (launched === 0) {
    toast.error("Aucun ajout de lead lancé", { description: failureLines.join(" · ") })
    return
  }
  toast.success(`${launched} ajout${plural(launched)} de lead lancé${plural(launched)}`, {
    description: [launchedToastDescription("Un job par candidat"), ...failureLines].join(" · "),
  })
}

interface Props {
  // Le bouton du job de sourcing, lu côté serveur : la sélection s'affiche sans attendre son dernier run.
  sourceButton: ReactNode
}

export function SourcingActions({ sourceButton }: Props) {
  const router = useRouter()
  const { selected, retain, clear } = useSourcingSelection()
  const [pending, setPending] = useState(false)

  const noSelection = selected.length === 0

  async function keep() {
    setPending(true)
    try {
      const result = await keepCandidates(selected, crypto.randomUUID())
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      const { launched, failures } = result.value
      toastKept(launched, failures)
      // Un ajout refusé reste sélectionné pour être relancé ; tout est parti : la sélection se vide.
      retain(failures.map(({ candidateId }) => candidateId))
      router.refresh()
    } finally {
      setPending(false)
    }
  }

  async function drop() {
    setPending(true)
    try {
      const result = await dropCandidates(selected)
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      const { dropped } = result.value
      toast.success(`${dropped} candidat${plural(dropped)} écarté${plural(dropped)}`)
      clear()
      router.refresh()
    } finally {
      setPending(false)
    }
  }

  return (
    <span className={ADMIN_HEADER_ACTIONS_CLASS}>
      {sourceButton}
      <Button variant="outline" disabled={noSelection || pending} onClick={() => void drop()}>
        <X aria-hidden data-icon="inline-start" />
        {DROP_LABEL}
      </Button>
      <Button disabled={noSelection || pending} onClick={() => void keep()}>
        <UserPlus aria-hidden data-icon="inline-start" />
        {noSelection ? KEEP_LABEL : `${KEEP_LABEL} (${selected.length})`}
      </Button>
    </span>
  )
}
