import { Suspense, type ReactNode } from "react"
import type { Route } from "next"

import { CreateLinkButton } from "@/components/features/admin/form/CreateLinkButton"
import { DataTableSkeleton } from "@/components/features/admin/table/DataTableSkeleton"
import { AdminPageShell } from "@/components/layout/admin/AdminPageShell"

// Le repli par défaut est le squelette de la table ; une page qui porte plus qu'elle fournit le sien.
type Fallback =
  | { skeletonWidths: readonly number[]; fallback?: never }
  | { fallback: ReactNode; skeletonWidths?: never }

type Props<T extends string> = Fallback & {
  title: string
  subtitle?: string
  create?: { href: Route<T>; label: string }
  actions?: ReactNode
  children: ReactNode
}

export function AdminListPage<T extends string>({
  title,
  subtitle,
  create,
  actions,
  skeletonWidths,
  fallback,
  children,
}: Props<T>) {
  return (
    <AdminPageShell
      title={title}
      subtitle={subtitle}
      actions={create ? <CreateLinkButton href={create.href} label={create.label} /> : actions}
    >
      <Suspense
        fallback={skeletonWidths ? <DataTableSkeleton columnWidths={skeletonWidths} /> : fallback}
      >
        {children}
      </Suspense>
    </AdminPageShell>
  )
}
