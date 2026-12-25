import { Suspense, type ComponentProps, type ReactNode } from "react"
import { Plus } from "lucide-react"

import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"

type Props = Omit<ComponentProps<typeof Button>, "children" | "asChild"> & { label: string }

export function CreateButton({ label, ...props }: Props) {
  return (
    <Button type="button" {...props}>
      <Plus aria-hidden data-icon="inline-start" />
      <CompactLabel>{label}</CompactLabel>
    </Button>
  )
}

// Bouton d'en-tête qui attend une lecture sans cache : sous <Suspense>, inactif le temps qu'elle arrive.
export function HeaderCreateButton({ label, children }: { label: string; children: ReactNode }) {
  return <Suspense fallback={<CreateButton label={label} disabled />}>{children}</Suspense>
}
