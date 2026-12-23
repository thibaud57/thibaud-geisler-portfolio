"use client"

import type { Route } from "next"
import type { ReactNode, SubmitEvent } from "react"

import { FormBar } from "@/components/features/admin/form/FormBar"
import { FormColumns } from "@/components/features/admin/form/FormColumns"
import { ADMIN_SCREEN_TITLE_CLASS } from "@/components/layout/admin/AdminPageShell"
import { cn } from "@/lib/utils"

interface Props<T extends string> {
  title: string
  cancelHref: Route<T>
  pending: boolean
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void
  main: ReactNode
  aside: ReactNode
  actions?: ReactNode
  // Pour les champs reliés au formulaire par `form`.
  formId?: string
}

export function FormPage<T extends string>({
  title,
  cancelHref,
  pending,
  onSubmit,
  main,
  aside,
  actions,
  formId,
}: Props<T>) {
  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <FormBar cancelHref={cancelHref} pending={pending} actions={actions}>
        <h1 className={cn("min-w-0 truncate", ADMIN_SCREEN_TITLE_CLASS)}>{title}</h1>
      </FormBar>

      <FormColumns main={main} aside={aside} stickyAside />
    </form>
  )
}
