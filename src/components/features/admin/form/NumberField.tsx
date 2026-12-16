import type { ComponentProps } from "react"

import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { cn } from "@/lib/utils"

type Props = Omit<ComponentProps<typeof FieldInput>, "type" | "inputMode"> & {
  // Valeur décimale (clavier adapté) ; le pas (`step`) reste celui que l'écran transmet.
  decimal?: true
}

export function NumberField({ decimal, className, ...props }: Props) {
  return (
    <FieldInput
      type="number"
      inputMode={decimal ? "decimal" : "numeric"}
      className={cn("text-right tabular-nums", className)}
      {...props}
    />
  )
}
