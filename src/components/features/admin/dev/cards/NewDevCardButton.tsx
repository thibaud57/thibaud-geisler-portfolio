import { DevCardFormDialog } from "@/components/features/admin/dev/cards/DevCardFormDialog"
import { HeaderCreateButton } from "@/components/features/admin/form/CreateButton"
import type { SingleSelectOption } from "@/components/features/admin/form/SingleSelectCombobox"

interface Props {
  // Promesse plutôt que lecture ici : la page la partage, `cache()` de React étant exclu sur une query Prisma (rule nextjs/data-fetching).
  projectOptions: Promise<SingleSelectOption[]>
}

async function LoadedButton({ projectOptions }: Props) {
  return <DevCardFormDialog card={null} projectOptions={await projectOptions} />
}

export function NewDevCardButton({ projectOptions }: Props) {
  return (
    <HeaderCreateButton label="Nouvelle carte">
      <LoadedButton projectOptions={projectOptions} />
    </HeaderCreateButton>
  )
}
