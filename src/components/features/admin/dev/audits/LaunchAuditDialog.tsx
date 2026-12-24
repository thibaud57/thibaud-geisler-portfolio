"use client"

import { Rocket } from "lucide-react"
import { useRouter } from "next/navigation"
import { useActionState, useId, useRef, useState } from "react"

import { useActiveRuns } from "@/components/features/admin/agents/ActiveRunsProvider"
import { toastAuditLaunched } from "@/components/features/admin/dev/audits/audit-launched-toast"
import { CreateButton } from "@/components/features/admin/form/CreateButton"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import {
  SingleSelectCombobox,
  type SingleSelectOption,
} from "@/components/features/admin/form/SingleSelectCombobox"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { devAuditPagePath } from "@/lib/admin/routes"
import { createIdempotencyKeys, type IdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { LAUNCH_AUDIT_LABEL } from "@/lib/dev/audits"
import { DEV_CARD_FIELD_LABELS } from "@/lib/dev/dev-cards"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import { launchAuditAction } from "@/server/actions/dev-audits"
import type { DevAuditLaunchState } from "@/server/actions/dev-audits.types"

const NO_PROJECT_MESSAGE = "Aucun projet avec un dépôt. Renseignez-en un d'abord."

// Par projet : une clé commune rejouerait celle du projet précédent après un échec.
const launchScopeOf = (projectId: string): string => `audit:${projectId}`

interface Props {
  // Les seuls projets qui ont un dépôt.
  projectOptions: readonly SingleSelectOption[]
}

export function LaunchAuditDialog({ projectOptions }: Props) {
  // Hors du formulaire, remonté à chaque ouverture : une réponse perdue se rejoue sous la même clé.
  const [launchKeys] = useState(createIdempotencyKeys)

  return (
    <FormDialog trigger={<CreateButton label={LAUNCH_AUDIT_LABEL} />}>
      {(onDone) => (
        <LaunchAuditForm projectOptions={projectOptions} launchKeys={launchKeys} onDone={onDone} />
      )}
    </FormDialog>
  )
}

function LaunchAuditForm({
  projectOptions,
  launchKeys,
  onDone,
}: Props & { launchKeys: IdempotencyKeys; onDone: () => void }) {
  const id = useId()
  const router = useRouter()
  const { refresh } = useActiveRuns()
  const [state, submitAction, pending] = useActionState<DevAuditLaunchState, FormData>(
    launchAuditAction,
    INITIAL_FORM_STATE,
  )
  const [projectId, setProjectId] = useState<string | null>(projectOptions[0]?.value ?? null)
  // Le champ peut changer pendant l'envoi : la clé et le toast suivent le projet envoyé.
  const sentProjectId = useRef<string | null>(null)
  const handleSubmit = useFormActionSubmit(submitAction, (formData) => {
    sentProjectId.current = projectId
    // Sans projet, le serveur refuse avant de lire la clé.
    if (projectId !== null) {
      formData.set("idempotencyKey", launchKeys.keyFor(launchScopeOf(projectId)))
    }
    return true
  })

  // Le refus vaut pour le projet envoyé : en changer l'efface.
  const [dismissed, setDismissed] = useState<DevAuditLaunchState | null>(null)

  useSaveFeedback(state, {
    onSaved: () => {
      const sent = sentProjectId.current
      if (state.ok !== true || sent === null) return
      launchKeys.forget(launchScopeOf(sent))
      const projectName = projectOptions.find(({ value }) => value === sent)?.label ?? null
      toastAuditLaunched(projectName)
      refresh()
      onDone()
      router.push(devAuditPagePath(state.id))
    },
  })

  return (
    <FormDialogForm
      title={LAUNCH_AUDIT_LABEL}
      description="Lancer un audit sur un projet."
      pending={pending}
      onSubmit={handleSubmit}
      submit={{ label: "Lancer", pendingLabel: "Lancement...", icon: Rocket }}
    >
      <div className="sm:col-span-2">
        <SingleSelectCombobox
          id={`${id}-projectId`}
          name="projectId"
          label={DEV_CARD_FIELD_LABELS.projectId}
          options={projectOptions}
          value={projectId}
          onChange={(next) => {
            setProjectId(next)
            setDismissed(state)
          }}
          errors={dismissed === state ? undefined : state.errors.projectId}
          modal
          placeholder="Choisir un projet"
          searchPlaceholder="Rechercher un projet"
          emptyMessage="Aucun projet ne correspond."
          help={projectOptions.length === 0 ? NO_PROJECT_MESSAGE : undefined}
        />
      </div>
    </FormDialogForm>
  )
}
