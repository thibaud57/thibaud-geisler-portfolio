/** La pastille d'une série, de la couleur de son tracé. */
export function SeriesDot({ color }: { color: string | undefined }) {
  return (
    <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
  )
}
