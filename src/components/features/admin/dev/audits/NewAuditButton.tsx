import { LaunchAuditDialog } from "@/components/features/admin/dev/audits/LaunchAuditDialog"
import { HeaderCreateButton } from "@/components/features/admin/form/CreateButton"
import type { SingleSelectOption } from "@/components/features/admin/form/SingleSelectCombobox"
import { LAUNCH_AUDIT_LABEL } from "@/lib/dev/audits"

interface Props {
  // Promesse plutôt que lecture ici : sous <Suspense>, le bouton attend sans retenir la page.
  projectOptions: Promise<SingleSelectOption[]>
}

async function LoadedButton({ projectOptions }: Props) {
  return <LaunchAuditDialog projectOptions={await projectOptions} />
}

export function NewAuditButton({ projectOptions }: Props) {
  return (
    <HeaderCreateButton label={LAUNCH_AUDIT_LABEL}>
      <LoadedButton projectOptions={projectOptions} />
    </HeaderCreateButton>
  )
}
