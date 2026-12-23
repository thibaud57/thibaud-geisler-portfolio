import { HeaderCreateButton } from "@/components/features/admin/form/CreateButton"
import { ProspectingActionFormDialog } from "@/components/features/admin/prospecting-actions/ProspectingActionFormDialog"
import type { PersonOption } from "@/server/queries/persons"

interface Props {
  // Promesse plutôt que lecture ici : la page la partage, `cache()` de React étant exclu sur une query Prisma (rule nextjs/data-fetching).
  personOptions: Promise<PersonOption[]>
}

async function NewActionButton({ personOptions }: Props) {
  return <ProspectingActionFormDialog action={null} personOptions={await personOptions} />
}

export function NewActionHeaderButton({ personOptions }: Props) {
  return (
    <HeaderCreateButton label="Nouvelle action">
      <NewActionButton personOptions={personOptions} />
    </HeaderCreateButton>
  )
}
