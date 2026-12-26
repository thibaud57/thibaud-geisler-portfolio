import { ExternalLink } from "lucide-react"
import type { Route } from "next"
import Link from "next/link"

import { RowActionButton } from "@/components/features/admin/table/RowActionButton"

// Action unique d'une ligne en lecture seule : elle mène à l'écran qui la porte.
export function OpenRowLink({ label, href }: { label: string; href: Route }) {
  return (
    <RowActionButton aria-label={label} asChild>
      <Link href={href} prefetch={false}>
        <ExternalLink aria-hidden className="size-4" />
      </Link>
    </RowActionButton>
  )
}
