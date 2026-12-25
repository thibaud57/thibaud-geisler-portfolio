import type { ComponentProps } from "react"
import { Plus } from "lucide-react"

import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"

// Les props passent au bouton : le déclencheur de la fenêtre y pose les siennes.
export function NewPurchaseTrigger(props: ComponentProps<typeof Button>) {
  return (
    <Button type="button" {...props}>
      <Plus aria-hidden data-icon="inline-start" />
      <CompactLabel>Nouvel achat</CompactLabel>
    </Button>
  )
}
