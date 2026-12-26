import type { ReactNode } from "react"

import { PageRecordProvider, usePageRecord } from "@/components/features/admin/detail/page-record"
import { TooltipProvider } from "@/components/ui/tooltip"

/** Le `wrapper` d'un composant de page qui publie une fiche et porte des infobulles. */
export function PageProviders({ children }: { children: ReactNode }) {
  return (
    <PageRecordProvider>
      <TooltipProvider>{children}</TooltipProvider>
    </PageRecordProvider>
  )
}

/** La fiche que la page publie à l'assistant, lue dans un `status`. */
export function PublishedRecord() {
  return <output>{usePageRecord().detail?.id ?? "aucune fiche"}</output>
}
