import type { ComponentProps } from "react"

import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { cn } from "@/lib/utils"

type InputProps = ComponentProps<typeof FieldInput>

type Props = Omit<InputProps, "type" | "inputMode" | "step"> &
  (
    | {
        // Valeur décimale (clavier adapté) ; le pas (`step`) reste celui que l'écran transmet.
        decimal?: true
        step?: InputProps["step"]
        signed?: never
      }
    // Un champ `number` refuse le « − » que l'app affiche, tapé ou collé : un montant signé se saisit en texte, au clavier entier (le décimal d'iOS n'a pas de signe moins).
    | { signed: true; decimal?: never; step?: never }
  )

const keyboardOf = ({ decimal, signed }: Pick<Props, "decimal" | "signed">) => {
  if (signed) return "text"
  return decimal ? "decimal" : "numeric"
}

export function NumberField({ decimal, signed, className, ...props }: Props) {
  return (
    <FieldInput
      type={signed ? "text" : "number"}
      inputMode={keyboardOf({ decimal, signed })}
      className={cn("text-right tabular-nums", className)}
      {...props}
    />
  )
}
