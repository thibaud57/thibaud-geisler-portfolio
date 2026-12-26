/** Le pied d'une modale est fixe : un refus posé sous la vue passerait inaperçu. */
export const revealInView = (node: HTMLElement | null) => {
  node?.scrollIntoView({ block: "nearest" })
}

/** Le refus qui porte sur tout le formulaire et non sur un champ. */
export function FormError({ message }: { message: string | null | undefined }) {
  return message ? (
    <p ref={revealInView} role="alert" className="text-sm text-destructive sm:col-span-2">
      {message}
    </p>
  ) : null
}
