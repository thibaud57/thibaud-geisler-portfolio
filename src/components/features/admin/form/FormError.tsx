import type { Ref } from "react"

/** Le pied d'une modale est fixe : un refus posé sous la vue passerait inaperçu. */
export const revealInView = (node: HTMLElement | null) => {
  node?.scrollIntoView({ block: "nearest" })
}

interface Props {
  message: string | null | undefined
  ref?: Ref<HTMLParagraphElement>
}

/** Le refus qui porte sur tout le formulaire et non sur un champ. */
export function FormError({ message, ref }: Props) {
  return message ? (
    <p ref={ref} role="alert" className="text-sm text-destructive sm:col-span-2">
      {message}
    </p>
  ) : null
}
