"use client"

import { useRouter } from "next/navigation"
import type { ComponentProps } from "react"

import { NewSpecSessionDialog } from "@/components/features/admin/dev/specs/NewSpecSessionDialog"
import { devSpecSessionPath } from "@/lib/admin/routes"

type Props = Omit<ComponentProps<typeof NewSpecSessionDialog>, "onLaunched">

/** « Nouvelle session » qui mène à la page de la session lancée. Une carte, elle, reste à l'écran. */
export function OpeningSpecSessionDialog(props: Props) {
  const router = useRouter()

  return (
    <NewSpecSessionDialog
      {...props}
      onLaunched={(id) => {
        router.push(devSpecSessionPath(id))
      }}
    />
  )
}
