import type { ReactNode } from "react"

interface LabelProps {
  label: string
  // Ce qui précise le libellé, sous lui : la base d'un montant, une mesure, un nombre ou un numéro.
  hint?: string | null
}

export function TreasuryCardLabel({ label, hint }: LabelProps) {
  return (
    <span className="flex min-w-0 flex-col">
      {label}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </span>
  )
}

export function TreasuryCardLine({ children, ...label }: LabelProps & { children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <TreasuryCardLabel {...label} />
      <span className="shrink-0 tabular-nums">{children}</span>
    </div>
  )
}
