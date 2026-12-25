"use client"

import { Rocket } from "lucide-react"
import { useRouter } from "next/navigation"
import { useActionState, useId, useRef, useState } from "react"

import { useActiveRuns } from "@/components/features/admin/agents/ActiveRunsProvider"
import { toastAuditLaunched } from "@/components/features/admin/dev/audits/audit-launched-toast"
import { CreateButton } from "@/components/features/admin/form/CreateButton"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { SelectField } from "@/components/features/admin/form/SelectField"
import { SingleSelectCombobox } from "@/components/features/admin/form/SingleSelectCombobox"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { devAuditPagePath } from "@/lib/admin/routes"
import { createIdempotencyKeys, type IdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import {
  AUDIT_FIELD_LABELS,
  AUDIT_KIND_ICONS,
  AUDIT_KIND_LABELS,
  auditTargetKeyOf,
  DEV_AUDIT_KINDS,
  LAUNCH_AUDIT_LABEL,
  type DevAuditKind,
} from "@/lib/dev/audits"
import { DEV_CARD_FIELD_LABELS } from "@/lib/dev/dev-cards"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import { launchAuditAction } from "@/server/actions/dev-audits"
import type { DevAuditLaunchState } from "@/server/actions/dev-audits.types"
import type { DevProjectOption } from "@/server/queries/dev-projects"

const NO_PROJECT_MESSAGE = "Aucun projet avec un dépôt. Renseignez-en un d'abord."
const SITE_AUDIT_HELP =
  "Un audit de site exige un dépôt et un site, à renseigner sur la fiche du projet."

// Par type et par projet : une clé commune rejouerait l'audit précédent après un échec.
const launchScopeOf = (kind: DevAuditKind, projectId: string): string =>
  `audit:${auditTargetKeyOf(projectId, kind)}`

interface Props {
  // Les seuls projets qui ont un dépôt.
  projectOptions: readonly DevProjectOption[]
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
  const [kind, setKind] = useState<DevAuditKind>("DEPOT")
  const [projectId, setProjectId] = useState<string | null>(projectOptions[0]?.value ?? null)
  const optionsOf = (of: DevAuditKind) =>
    projectOptions.filter(({ hasSite }) => of === "DEPOT" || hasSite)
  const options = optionsOf(kind)
  const noProjectHelp = options.length === 0 ? NO_PROJECT_MESSAGE : undefined
  // Les champs peuvent changer pendant l'envoi : la clé et le toast suivent ce qui est envoyé.
  const sent = useRef<{ kind: DevAuditKind; projectId: string } | null>(null)
  const handleSubmit = useFormActionSubmit(submitAction, (formData) => {
    sent.current = projectId === null ? null : { kind, projectId }
    // Sans projet, le serveur refuse avant de lire la clé.
    if (projectId !== null) {
      formData.set("idempotencyKey", launchKeys.keyFor(launchScopeOf(kind, projectId)))
    }
    return true
  })

  // Le refus vaut pour le type et le projet envoyés : en changer l'efface.
  const [dismissed, setDismissed] = useState<DevAuditLaunchState | null>(null)

  useSaveFeedback(state, {
    onSaved: () => {
      const launched = sent.current
      if (state.ok !== true || launched === null) return
      launchKeys.forget(launchScopeOf(launched.kind, launched.projectId))
      const project = projectOptions.find(({ value }) => value === launched.projectId)
      toastAuditLaunched(launched.kind, project?.label ?? null)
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
      <SelectField
        id={`${id}-kind`}
        name="kind"
        label={AUDIT_FIELD_LABELS.audit}
        options={DEV_AUDIT_KINDS}
        labels={AUDIT_KIND_LABELS}
        icons={AUDIT_KIND_ICONS}
        value={kind}
        onValueChange={(next) => {
          setKind(next)
          // Un projet sans site quitte le champ : aucun autre ne prend sa place sans avoir été choisi.
          if (!optionsOf(next).some(({ value }) => value === projectId)) setProjectId(null)
          setDismissed(state)
        }}
        errors={undefined}
      />
      <SingleSelectCombobox
        id={`${id}-projectId`}
        name="projectId"
        label={DEV_CARD_FIELD_LABELS.projectId}
        options={options}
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
        help={kind === "SITE" ? SITE_AUDIT_HELP : noProjectHelp}
      />
    </FormDialogForm>
  )
}
